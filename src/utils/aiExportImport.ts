import { getGlobalLegacyOfferIdMap } from '../data/universities/resolver';
import type {
  AppState,
  ClassOffer,
  Course,
  CourseCatalog,
  CourseCategory,
  PlannedSemester,
  Scenario,
  TimeSlot,
} from '../types';
import { computeCreditSummary, computeCriticalPath } from './dependencyGraph';
import { getDefaultAutoBalanceConfig } from './semesterBalancer';
import { formatMinutes, nextTermCode, uid } from './semesterUtils';
import { parseQuickSlots } from './slotParser';
import { clampDifficulty, clampOptionalDifficulty, formatDifficultyValue } from './storage';

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const exactFence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (exactFence) return exactFence[1].trim();
  // Also tolerate AI replies with explanatory text before/after a ```json block
  const embeddedFence = trimmed.match(/```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```/i);
  if (embeddedFence) return embeddedFence[1].trim();
  return trimmed;
}

function formatOfferSlots(slots: TimeSlot[]): string {
  return slots
    .map(
      (s) =>
        `${s.day} ${formatMinutes(s.startMinutes)}-${formatMinutes(s.endMinutes)}${
          s.type && s.type !== 'Teórica' ? ` (${s.type})` : ''
        }`
    )
    .join(', ');
}

/**
 * Generates a concise, structured Markdown dossier summarizing the student's
 * full academic state, ready to paste or upload to AGY / Gemini / ChatGPT.
 */
export function generateAiDossierMarkdown(
  state: AppState,
  activeScenario: Scenario,
  catalog?: CourseCatalog
): string {
  const completed = state.courses.filter((c) => c.status === 'concluida');
  const inProgress = state.courses.filter((c) => c.status === 'cursando');
  const pending = state.courses
    .filter((c) => c.status === 'pendente')
    .sort((a, b) => a.recommendedPeriod - b.recommendedPeriod || a.code.localeCompare(b.code));

  const creditSummary = computeCreditSummary(state.courses);
  const criticalPath = computeCriticalPath(state.courses);
  const balanceCfg = getDefaultAutoBalanceConfig(state.settings);
  const activeOffers = state.classOffers.filter((o) => o.active && o.slots.length > 0);
  const pendingOrCurrentCodes = new Set([
    ...pending.map((c) => c.code),
    ...inProgress.map((c) => c.code),
  ]);
  const relevantOffers = activeOffers.filter((o) => pendingOrCurrentCodes.has(o.courseCode));

  const lines: string[] = [];
  const courseTitle = catalog ? `${catalog.name} (${catalog.institution})` : 'Curso Personalizado';

  lines.push(`# Dossiê Acadêmico — GradePro`);
  lines.push('');
  lines.push(`- **Curso:** ${courseTitle}`);
  lines.push(`- **Situação atual:** ${state.settings.currentPeriod}º Período (${state.settings.currentSemesterLabel})`);
  lines.push(
    `- **Teto real de créditos/semestre:** ${(state.settings.maxCreditsLimit ?? 32) > 0 ? `${state.settings.maxCreditsLimit ?? 32} cr` : 'Sem teto institucional fixo'} (alerta de carga alta acima de ${state.settings.maxCreditsWarning} cr)`
  );
  lines.push(
    `- **Progresso:** ${creditSummary.overall.completed}/${creditSummary.overall.total} cr concluídos · ${creditSummary.overall.inProgress} cr cursando`
  );
  if (criticalPath.path.length > 0) {
    lines.push(
      `- **Caminho crítico restante (${criticalPath.length} semestres mín.):** \`${criticalPath.path.join(' → ')}\``
    );
  }
  lines.push('');

  // Explicit student balancing preferences
  lines.push(`## Preferências de Balanceamento do Aluno`);
  lines.push(
    `- **Carga por semestre:** priorizar equilíbrio de dificuldade (★) e até ${balanceCfg.maxCoursesPerSemester} matérias simultâneas (teto máximo real: ${balanceCfg.maxCreditsPerSemester} cr; acima de ${state.settings.maxCreditsWarning} cr é apenas alerta de carga alta)`
  );
  lines.push(
    `- **Teto de dificuldade (★):** ${
      balanceCfg.targetDifficultyPerSemester != null
        ? `máximo ~${formatDifficultyValue(balanceCfg.targetDifficultyPerSemester)}★/semestre`
        : 'distribuição equilibrada automaticamente entre os semestres'
    }`
  );
  lines.push(
    `- **Matérias muito difíceis (≥ ${formatDifficultyValue(balanceCfg.hardCourseThreshold)}★):** ${
      balanceCfg.maxHardCoursesPerSemester != null
        ? `no máximo ${balanceCfg.maxHardCoursesPerSemester} juntas por semestre`
        : 'sem limite fixo'
    }`
  );
  if (balanceCfg.avoidPairs.length > 0) {
    lines.push(
      `- **Não cursar juntas no mesmo semestre:** ${balanceCfg.avoidPairs
        .map(([a, b]) => `\`${a}\` + \`${b}\``)
        .join(', ')}`
    );
  }
  lines.push(
    `- **Prioridades:** ${
      balanceCfg.prioritizeCriticalPath ? 'priorizar caminho crítico' : 'sem foco rígido no caminho crítico'
    }${
      balanceCfg.lowPriorityNoUnlock
        ? '; prioridade baixa para matérias que não destravam nenhuma outra'
        : ''
    }${
      balanceCfg.dayCondensationBias !== 'none'
        ? `; viés ${balanceCfg.dayCondensationBias === 'strong' ? 'forte' : 'moderado'} para condensar aulas em menos dias da semana`
        : ''
    }${
      balanceCfg.workloadCurve !== 'balanced'
        ? `; curva de carga para estágio (${
            balanceCfg.workloadCurve === 'strong_front_loaded'
              ? 'bem mais pesado nos próximos períodos e bem leve no final'
              : 'mais pesado nos próximos períodos e mais leve no final'
          })`
        : ''
    }`
  );
  if (balanceCfg.targetGraduationTerm) {
    const targetLabel =
      balanceCfg.targetGraduationTerm === 'recommended'
        ? 'prazo recomendado do curso (sem atrasar)'
        : balanceCfg.targetGraduationTerm === 'minimum'
          ? 'o mínimo possível de períodos (modo intensivo)'
          : `até **${balanceCfg.targetGraduationTerm}**`;
    const capText =
      balanceCfg.maxCreditsPerSemester > 0
        ? `teto de ${balanceCfg.maxCreditsPerSemester} cr`
        : 'sem teto fixo de créditos';
    lines.push(
      `- **Meta de formatura:** ${targetLabel} (se necessário para cumprir este prazo, pode flexibilizar o limite de matérias difíceis juntas ou o nº de matérias por período, respeitando pré-requisitos e ${capText}).`
    );
  }
  lines.push('');
  lines.push(`## 1. Matérias Concluídas (${completed.length})`);
  if (completed.length === 0) {
    lines.push('_Nenhuma marcada como concluída._');
  } else {
    lines.push(completed.map((c) => `\`${c.code}\` (${c.name})`).join(', '));
  }
  lines.push('');

  // In progress
  lines.push(`## 2. Cursando Agora — ${state.settings.currentSemesterLabel} (${inProgress.length})`);
  if (inProgress.length === 0) {
    lines.push('_Nenhuma marcada como cursando._');
  } else {
    for (const c of inProgress) {
      lines.push(
        `- \`${c.code}\` **${c.name}** — ${c.credits.total} cr · ${formatDifficultyValue(c.difficulty)}★`
      );
    }
  }
  lines.push('');

  // Pending table
  lines.push(`## 3. Matérias Pendentes (${pending.length})`);
  lines.push('| Código | Disciplina | Per. | Créd. | Dif. (0.5–5★) | Pré-requisitos | Co-requisitos |');
  lines.push('| :--- | :--- | :---: | :---: | :---: | :--- | :--- |');
  for (const c of pending) {
    const prereqs = c.prerequisites.length > 0 ? c.prerequisites.join(', ') : '—';
    const coreqs = c.corequisites.length > 0 ? c.corequisites.join(', ') : '—';
    lines.push(
      `| \`${c.code}\` | ${c.name} | ${c.recommendedPeriod}º | ${c.credits.total} | ${formatDifficultyValue(c.difficulty)}★ | ${prereqs} | ${coreqs} |`
    );
  }
  lines.push('');

  // Relevant active class offers
  lines.push(`## 4. Turmas e Horários Ativos (${relevantOffers.length})`);
  if (relevantOffers.length === 0) {
    lines.push('_Nenhuma turma ativa cadastrada para as matérias pendentes._');
  } else {
    const coursesByCode = new Map(state.courses.map((c) => [c.code, c]));
    for (const offer of relevantOffers) {
      const parent = coursesByCode.get(offer.courseCode);
      const effectiveDiff =
        typeof offer.difficultyOverride === 'number'
          ? `${formatDifficultyValue(offer.difficultyOverride)}★ (específica da turma)`
          : `${formatDifficultyValue(parent?.difficulty ?? 3)}★ (padrão)`;
      const prof = offer.professor ? ` · Prof. ${offer.professor}` : '';
      const notes = offer.notes ? ` · _${offer.notes}_` : '';
      lines.push(
        `- \`${offer.courseCode}\` **${offer.name}** (\`id: ${offer.id}\`)${prof} · Dif: ${effectiveDiff} · Horários: ${formatOfferSlots(offer.slots)}${notes}`
      );
    }
  }
  lines.push('');

  // Blocked slots & current scenario
  lines.push(`## 5. Cenário Atual (${activeScenario.name}) & Horários Bloqueados`);
  const globalBlocked = state.settings.blockedSlots ?? [];
  if (globalBlocked.length > 0) {
    lines.push('### Horários Proibidos (Global / Multi-período)');
    for (const b of globalBlocked) {
      const scope =
        !b.termCodes || b.termCodes.length === 0
          ? 'Todos os períodos'
          : `Períodos: ${b.termCodes.join(', ')}`;
      const reason = b.label.trim() ? ` — ${b.label.trim()}` : '';
      lines.push(
        `- ${b.day} ${formatMinutes(b.startMinutes)}-${formatMinutes(b.endMinutes)} [${scope}]${reason}`
      );
    }
    lines.push('');
  }
  for (const sem of activeScenario.semesters) {
    const coursesList =
      sem.selectedCourses.length > 0
        ? sem.selectedCourses
            .map((s) => (s.classOfferId ? `${s.courseCode}[${s.classOfferId}]` : s.courseCode))
            .join(', ')
        : 'vazio';
    const blocks =
      sem.blockedSlots.length > 0
        ? ` | Bloqueios locais: ${sem.blockedSlots
            .map(
              (b) =>
                `${b.day} ${formatMinutes(b.startMinutes)}-${formatMinutes(b.endMinutes)}${
                  b.label.trim() ? ` (${b.label.trim()})` : ''
                }`
            )
            .join('; ')}`
        : '';
    lines.push(`- **${sem.label}:** ${coursesList}${blocks}`);
  }
  lines.push('');

  // Prompt instruction + importable JSON schema
  lines.push(`## 6. Pedido para a IA (Formato de Resposta Importável no GradePro)`);
  lines.push(
    `Monte um plano de semestres balanceado (equilibrando a soma de dificuldade ★ por período, respeitando pré/co-requisitos, evitando choques de horário entre turmas e respeitando bloqueios pessoais, além de considerar afinidades conceituais entre matérias).`
  );
  lines.push('');
  lines.push(
    `Ao final da sua explicação, inclua um bloco \`json\` exatamente neste formato para eu importar direto no GradePro:`
  );
  lines.push('```json');
  lines.push(
    JSON.stringify(
      {
        format: 'gradepro-ai-plan',
        scenarioName: 'Plano Balanceado (IA)',
        semesters: [
          {
            termCode: nextTermCode(state.settings.currentSemesterLabel),
            periodNumber: state.settings.currentPeriod + 1,
            courses: [
              { courseCode: 'CODIGO1', classOfferId: 'id-opcional-da-turma-ou-null' },
            ],
          },
        ],
      },
      null,
      2
    )
  );
  lines.push('```');

  return lines.join('\n');
}

export type AiPlanImportResult =
  | { ok: true; scenario: Scenario; warnings: string[] }
  | { ok: false; error: string };

/**
 * Parses a JSON plan produced by an AI (or user) into a new GradePro Scenario.
 */
export function parseAiPlanImport(rawInput: string, state: AppState): AiPlanImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripMarkdownFences(rawInput));
  } catch {
    return {
      ok: false,
      error: 'JSON inválido. Cole apenas o bloco JSON gerado pela IA.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Estrutura JSON inválida.' };
  }

  const obj = parsed as Record<string, unknown>;
  const rawSemesters = obj.semesters;
  if (!Array.isArray(rawSemesters) || rawSemesters.length === 0) {
    return {
      ok: false,
      error: 'O JSON precisa conter uma lista "semesters" com pelo menos 1 semestre.',
    };
  }

  const validCodes = new Set(state.courses.map((c) => c.code.toUpperCase()));
  const offersById = new Map(state.classOffers.map((o) => [o.id, o]));
  const legacyOfferMap = getGlobalLegacyOfferIdMap();
  const offersByCourse = new Map<string, ClassOffer[]>();
  for (const o of state.classOffers) {
    if (!offersByCourse.has(o.courseCode)) offersByCourse.set(o.courseCode, []);
    offersByCourse.get(o.courseCode)!.push(o);
  }

  const warnings: string[] = [];
  const semesters: PlannedSemester[] = [];
  let runningTerm = nextTermCode(state.settings.currentSemesterLabel);
  let runningPeriod = state.settings.currentPeriod + 1;

  for (let i = 0; i < rawSemesters.length; i++) {
    const item = rawSemesters[i] as Record<string, unknown>;
    const termCode =
      typeof item?.termCode === 'string' && item.termCode.trim()
        ? item.termCode.trim()
        : runningTerm;
    const periodNumber =
      typeof item?.periodNumber === 'number' && Number.isFinite(item.periodNumber)
        ? Math.max(1, Math.round(item.periodNumber))
        : runningPeriod;
    const label =
      typeof item?.label === 'string' && item.label.trim()
        ? item.label.trim()
        : `${termCode} (${periodNumber}º Período)`;

    const rawCourses = Array.isArray(item?.courses)
      ? item.courses
      : Array.isArray(item?.selectedCourses)
        ? item.selectedCourses
        : [];

    const selectedCourses: PlannedSemester['selectedCourses'] = [];
    const seenInSem = new Set<string>();

    for (const entry of rawCourses) {
      let code = '';
      let offerRef: string | null = null;

      if (typeof entry === 'string') {
        code = entry.trim().toUpperCase();
      } else if (entry && typeof entry === 'object') {
        const e = entry as Record<string, unknown>;
        code = String(e.courseCode ?? e.code ?? '').trim().toUpperCase();
        if (typeof e.classOfferId === 'string' && e.classOfferId.trim()) {
          offerRef = e.classOfferId.trim();
        } else if (typeof e.offerName === 'string' && e.offerName.trim()) {
          offerRef = e.offerName.trim();
        }
      }

      if (!code || seenInSem.has(code)) continue;
      if (!validCodes.has(code)) {
        warnings.push(`Código ignorado (não existe no curso): ${code}`);
        continue;
      }

      let resolvedOfferId: string | null = null;
      if (offerRef) {
        const mappedRef = legacyOfferMap[offerRef] ?? offerRef;
        const direct = offersById.get(mappedRef);
        if (direct && direct.courseCode === code) {
          resolvedOfferId = direct.id;
        } else {
          const byName = (offersByCourse.get(code) ?? []).find(
            (o) => o.name.toLowerCase() === offerRef!.toLowerCase()
          );
          if (byName) resolvedOfferId = byName.id;
          else warnings.push(`Turma "${offerRef}" não encontrada para ${code} (alocada sem turma).`);
        }
      }

      seenInSem.add(code);
      selectedCourses.push({ courseCode: code, classOfferId: resolvedOfferId });
    }

    semesters.push({
      id: uid('sem-ai'),
      termCode,
      periodNumber,
      label,
      selectedCourses,
      blockedSlots: [],
    });

    runningTerm = nextTermCode(termCode);
    runningPeriod = periodNumber + 1;
  }

  const scenarioName =
    typeof obj.scenarioName === 'string' && obj.scenarioName.trim()
      ? obj.scenarioName.trim()
      : `Plano IA (${new Date().toISOString().slice(0, 10)})`;

  return {
    ok: true,
    scenario: {
      id: uid('scenario-ai'),
      name: scenarioName,
      semesters,
    },
    warnings,
  };
}

export interface BatchCatalogImportData {
  name?: string;
  institution?: string;
  totalPeriods?: number;
  courses: Course[];
  classOffers: ClassOffer[];
  warnings: string[];
}

export type BatchCatalogImportResult =
  | { ok: true; data: BatchCatalogImportData }
  | { ok: false; error: string };

const VALID_CATEGORIES = new Set<CourseCategory>([
  'obrigatoria',
  'restrita',
  'condicionada',
  'livre',
]);

function normalizeCategory(raw: unknown): CourseCategory {
  if (typeof raw === 'string') {
    const clean = raw
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (VALID_CATEGORIES.has(clean as CourseCategory)) return clean as CourseCategory;
    if (clean.includes('restrit')) return 'restrita';
    if (clean.includes('condicion')) return 'condicionada';
    if (clean.includes('livr') || clean.includes('opt')) return 'livre';
  }
  return 'obrigatoria';
}

function normalizeCredits(raw: unknown): Course['credits'] {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const t = Math.max(0, Math.round(raw));
    return { total: t, theory: t, practice: 0 };
  }
  if (Array.isArray(raw)) {
    const total = Math.max(0, Number(raw[0]) || 0);
    const theory = Math.max(0, Number(raw[1]) || 0);
    const practice = Math.max(0, Number(raw[2]) || 0);
    return { total: total || theory + practice, theory, practice };
  }
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    const theory = Math.max(0, Number(o.theory) || 0);
    const practice = Math.max(0, Number(o.practice) || 0);
    const total = Math.max(0, Number(o.total) || theory + practice);
    return { total, theory, practice };
  }
  return { total: 4, theory: 4, practice: 0 };
}

/**
 * Parses a batch JSON of courses and/or class offers (e.g. generated by AGY from SIGA).
 * Supports both structured slots[] and quick text `schedule: "TER 10-12, QUI 10-12"`.
 */
export function parseBatchCatalogImport(rawInput: string): BatchCatalogImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripMarkdownFences(rawInput));
  } catch {
    return { ok: false, error: 'JSON inválido. Verifique a formatação.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'O JSON precisa ser um objeto ou lista.' };
  }

  const obj = Array.isArray(parsed)
    ? ({ courses: parsed } as Record<string, unknown>)
    : (parsed as Record<string, unknown>);

  // Support BOTH flat { courses, classOffers } AND normalized { curriculum, subjects, offers }
  const subjectsLookup =
    obj.subjects && typeof obj.subjects === 'object' && !Array.isArray(obj.subjects)
      ? (obj.subjects as Record<string, Record<string, unknown>>)
      : null;

  const rawCourses = Array.isArray(obj.courses)
    ? obj.courses
    : Array.isArray(obj.curriculum)
      ? obj.curriculum.map((ref) => {
          if (!ref || typeof ref !== 'object') return ref;
          const r = ref as Record<string, unknown>;
          const code = String(r.courseCode ?? r.code ?? '').trim().toUpperCase();
          const subj = subjectsLookup?.[code];
          return {
            ...r,
            code,
            name: r.name ?? subj?.name ?? code,
            credits: r.creditsOverride ?? r.credits ?? subj?.credits,
            difficulty: r.defaultDifficultyOverride ?? r.difficulty ?? subj?.defaultDifficulty,
          };
        })
      : [];
  const rawOffers = Array.isArray(obj.classOffers)
    ? obj.classOffers
    : Array.isArray(obj.offers)
      ? obj.offers
      : [];

  if (rawCourses.length === 0 && rawOffers.length === 0) {
    return {
      ok: false,
      error: 'Informe ao menos uma lista "courses" ou "classOffers" no JSON.',
    };
  }

  const warnings: string[] = [];
  const courses: Course[] = [];
  const seenCodes = new Set<string>();

  for (const item of rawCourses) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const code = String(c.code ?? c.id ?? '').trim().toUpperCase();
    const name = String(c.name ?? '').trim();
    if (!code || !name) {
      warnings.push('Disciplina ignorada por faltar "code" ou "name".');
      continue;
    }
    if (seenCodes.has(code)) continue;
    seenCodes.add(code);

    const period = Math.max(
      1,
      Math.min(16, Math.round(Number(c.recommendedPeriod ?? c.period ?? 1) || 1))
    );
    const prerequisites = Array.isArray(c.prerequisites)
      ? c.prerequisites.map((p) => String(p).trim().toUpperCase()).filter((p) => p && p !== code)
      : [];
    const corequisites = Array.isArray(c.corequisites)
      ? c.corequisites.map((p) => String(p).trim().toUpperCase()).filter((p) => p && p !== code)
      : [];

    const statusRaw = String(c.status ?? 'pendente').toLowerCase();
    const status: Course['status'] =
      statusRaw === 'concluida' || statusRaw === 'cursando' ? statusRaw : 'pendente';

    courses.push({
      id: code,
      code,
      name,
      recommendedPeriod: period,
      credits: normalizeCredits(c.credits),
      category: normalizeCategory(c.category),
      prerequisites,
      corequisites,
      minCreditsRequired:
        typeof c.minCreditsRequired === 'number' && c.minCreditsRequired > 0
          ? Math.round(c.minCreditsRequired)
          : undefined,
      status,
      difficulty: clampDifficulty(c.difficulty),
      isElectiveSlot: Boolean(c.isElectiveSlot) || code.startsWith('OPT-'),
      ...(c.inStudentPlan === true ? { inStudentPlan: true } : {}),
    });
  }

  const classOffers: ClassOffer[] = [];
  for (const item of rawOffers) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const courseCode = String(o.courseCode ?? '').trim().toUpperCase();
    const name = String(o.name ?? 'Turma A').trim();
    if (!courseCode) {
      warnings.push('Turma ignorada por faltar "courseCode".');
      continue;
    }

    let slots: TimeSlot[] = [];
    if (typeof o.schedule === 'string' && o.schedule.trim()) {
      const parsedSlots = parseQuickSlots(o.schedule);
      slots = parsedSlots.slots;
      if (parsedSlots.errors.length > 0) {
        warnings.push(`Turma ${courseCode} (${name}): ${parsedSlots.errors.join('; ')}`);
      }
    } else if (Array.isArray(o.slots)) {
      slots = o.slots
        .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === 'object')
        .map((s) => ({
          id: typeof s.id === 'string' && s.id ? s.id : uid('slot'),
          day: String(s.day ?? 'SEG').toUpperCase() as TimeSlot['day'],
          startMinutes: Number(s.startMinutes) || 480,
          endMinutes: Number(s.endMinutes) || 600,
          type: (s.type as TimeSlot['type']) ?? 'Teórica',
        }))
        .filter((s) => s.endMinutes > s.startMinutes);
    }

    if (slots.length === 0) {
      warnings.push(`Turma ${courseCode} (${name}) ignorada: nenhum horário válido.`);
      continue;
    }

    classOffers.push({
      id: typeof o.id === 'string' && o.id.trim() ? o.id.trim() : uid('offer-imp'),
      courseCode,
      name,
      professor: typeof o.professor === 'string' && o.professor.trim() ? o.professor.trim() : undefined,
      notes: typeof o.notes === 'string' && o.notes.trim() ? o.notes.trim() : undefined,
      difficultyOverride: clampOptionalDifficulty(o.difficultyOverride ?? o.difficulty),
      slots,
      active: o.active !== false,
    });
  }

  const maxPeriod = Math.max(
    typeof obj.totalPeriods === 'number' && obj.totalPeriods > 0 ? Math.round(obj.totalPeriods) : 0,
    ...courses.map((c) => c.recommendedPeriod),
    8
  );

  return {
    ok: true,
    data: {
      name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : undefined,
      institution:
        typeof obj.institution === 'string' && obj.institution.trim()
          ? obj.institution.trim()
          : undefined,
      totalPeriods: maxPeriod,
      courses,
      classOffers,
      warnings,
    },
  };
}

/**
 * Generates a compact prompt asking an AI (AGY / Gemini) to estimate or calibrate
 * 0.5–5.0 ★ difficulties for all courses (and optionally per-professor class offers).
 */
export function generateDifficultyCalibrationPrompt(
  state: AppState,
  catalog?: CourseCatalog
): string {
  const courseTitle = catalog ? `${catalog.name} (${catalog.institution})` : 'Curso Personalizado';
  const sorted = [...state.courses].sort(
    (a, b) => a.recommendedPeriod - b.recommendedPeriod || a.code.localeCompare(b.code)
  );
  const offersWithProf = state.classOffers.filter((o) => o.active && o.professor);

  const lines: string[] = [
    `# Calibração de Dificuldade (0.5 a 5.0 ★) — ${courseTitle}`,
    '',
    `Avalie a dificuldade realista de cada disciplina abaixo usando valores de **0.5 a 5.0 em passos de 0.5** (ex.: 1.5, 2.0, 3.5, 4.5, 5.0), considerando carga de estudo, reprovação típica e complexidade técnica.`,
    '',
    `## Disciplinas`,
    ...sorted.map(
      (c) =>
        `- \`${c.code}\` — ${c.name} (${c.recommendedPeriod}º per., ${c.credits.total} cr, atual: ${formatDifficultyValue(c.difficulty)}★)`
    ),
  ];

  if (offersWithProf.length > 0) {
    lines.push('');
    lines.push(`## Turmas com Professor (opcional: sobrescrever dificuldade específica)`);
    for (const o of offersWithProf) {
      lines.push(
        `- \`${o.id}\` (${o.courseCode} · ${o.name} · Prof. ${o.professor})`
      );
    }
  }

  lines.push('');
  lines.push(`Retorne ao final um bloco \`json\` exatamente neste formato para importar no GradePro:`);
  lines.push('```json');
  lines.push(
    JSON.stringify(
      {
        format: 'gradepro-difficulties',
        difficulties: {
          [sorted[0]?.code ?? 'CODIGO1']: 3.5,
          [sorted[1]?.code ?? 'CODIGO2']: 4.5,
        },
        offerDifficulties:
          offersWithProf.length > 0
            ? { [offersWithProf[0].id]: 4.0 }
            : {},
      },
      null,
      2
    )
  );
  lines.push('```');

  return lines.join('\n');
}

export type DifficultiesImportResult =
  | {
      ok: true;
      courseDifficulties: Record<string, number>;
      offerDifficulties: Record<string, number>;
      warnings: string[];
    }
  | { ok: false; error: string };

/**
 * Parses a JSON of course and/or class-offer difficulties (0.5–5.0 in 0.5 steps).
 * Accepts:
 * - { format: "gradepro-difficulties", difficulties: { CODE: 4.5 }, offerDifficulties?: { offerId: 3.5 } }
 * - Flat object { CODE: 4.5, ... }
 * - Array [{ code: "CODE", difficulty: 4.5 }, ...]
 */
export function parseDifficultiesImport(
  rawInput: string,
  state: AppState
): DifficultiesImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripMarkdownFences(rawInput));
  } catch {
    return {
      ok: false,
      error: 'JSON inválido. Cole o bloco JSON de dificuldades gerado pela IA.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Estrutura JSON inválida.' };
  }

  const validCourseCodes = new Set(state.courses.map((c) => c.code.toUpperCase()));
  const validOfferIds = new Set(state.classOffers.map((o) => o.id));
  const legacyOfferMap = getGlobalLegacyOfferIdMap();
  const courseDifficulties: Record<string, number> = {};
  const offerDifficulties: Record<string, number> = {};
  const warnings: string[] = [];

  const applyCourseEntry = (rawCode: string, rawVal: unknown) => {
    const code = rawCode.trim().toUpperCase();
    const num = typeof rawVal === 'number' ? rawVal : Number(rawVal);
    if (!Number.isFinite(num)) {
      warnings.push(`Valor inválido ignorado para ${code}.`);
      return;
    }
    if (!validCourseCodes.has(code)) {
      warnings.push(`Disciplina não encontrada no curso atual: ${code}`);
      return;
    }
    courseDifficulties[code] = clampDifficulty(num);
  };

  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const o = item as Record<string, unknown>;
      const code = String(o.code ?? o.courseCode ?? '');
      if (code) applyCourseEntry(code, o.difficulty);
    }
  } else {
    const obj = parsed as Record<string, unknown>;
    const diffSource =
      obj.difficulties && typeof obj.difficulties === 'object' && !Array.isArray(obj.difficulties)
        ? (obj.difficulties as Record<string, unknown>)
        : obj.courseDifficulties &&
            typeof obj.courseDifficulties === 'object' &&
            !Array.isArray(obj.courseDifficulties)
          ? (obj.courseDifficulties as Record<string, unknown>)
          : null;

    if (diffSource) {
      for (const [k, v] of Object.entries(diffSource)) {
        applyCourseEntry(k, v);
      }
    } else if (!obj.offerDifficulties) {
      // Treat top-level keys as flat { CODE: rating }
      for (const [k, v] of Object.entries(obj)) {
        if (k === 'format') continue;
        applyCourseEntry(k, v);
      }
    }

    const offerSource =
      obj.offerDifficulties &&
      typeof obj.offerDifficulties === 'object' &&
      !Array.isArray(obj.offerDifficulties)
        ? (obj.offerDifficulties as Record<string, unknown>)
        : null;

    if (offerSource) {
      for (const [rawOfferId, rawVal] of Object.entries(offerSource)) {
        const num = typeof rawVal === 'number' ? rawVal : Number(rawVal);
        if (!Number.isFinite(num)) {
          warnings.push(`Valor inválido ignorado para turma ${rawOfferId}.`);
          continue;
        }
        const resolvedId = validOfferIds.has(rawOfferId)
          ? rawOfferId
          : legacyOfferMap[rawOfferId] ?? rawOfferId;
        if (!validOfferIds.has(resolvedId)) {
          warnings.push(`Turma não encontrada: ${rawOfferId}`);
          continue;
        }
        offerDifficulties[resolvedId] = clampDifficulty(num);
      }
    }
  }

  const totalCount =
    Object.keys(courseDifficulties).length + Object.keys(offerDifficulties).length;
  if (totalCount === 0) {
    return {
      ok: false,
      error:
        'Nenhuma dificuldade correspondente às disciplinas/turmas deste curso foi encontrada no JSON.',
    };
  }

  return {
    ok: true,
    courseDifficulties,
    offerDifficulties,
    warnings,
  };
}

/**
 * Generates a universal, university-agnostic prompt so any student (from any university/portal)
 * can paste their curriculum PDF/HTML/screenshots/table into ChatGPT, Gemini, Claude, or AGY
 * and receive a ready-to-import GradePro course JSON.
 */
export function generateNewCourseAiPrompt(params?: {
  name?: string;
  institution?: string;
  totalPeriods?: number;
}): string {
  const courseName = params?.name?.trim() || 'Nome do Curso';
  const inst = params?.institution?.trim() || 'Nome da Universidade';
  const periods = params?.totalPeriods && params.totalPeriods > 0 ? params.totalPeriods : 8;

  const exampleJson = JSON.stringify(
    {
      name: courseName,
      institution: inst,
      totalPeriods: periods,
      courses: [
        {
          code: 'MAT101',
          name: 'Cálculo I',
          recommendedPeriod: 1,
          credits: { total: 4, theory: 4, practice: 0 },
          category: 'obrigatoria',
          prerequisites: [],
          corequisites: [],
          difficulty: 3.5,
        },
        {
          code: 'FIS102',
          name: 'Física II',
          recommendedPeriod: 2,
          credits: { total: 4, theory: 3, practice: 1 },
          category: 'obrigatoria',
          prerequisites: ['MAT101'],
          corequisites: ['MAT102'],
          difficulty: 4.0,
        },
      ],
      classOffers: [
        {
          courseCode: 'MAT101',
          name: 'T1',
          professor: 'Prof. Exemplo',
          schedule: 'SEG 08-10, QUA 08-10',
        },
        {
          courseCode: 'FIS102',
          name: 'T1',
          professor: 'Profa. Exemplo',
          schedule: 'TER 10-12, QUI 10-12, SEX 13-15 (Lab)',
        },
      ],
    },
    null,
    2
  );

  return [
    `Você é um assistente que converte grades curriculares e quadros de horários de qualquer universidade em JSON compatível com o aplicativo GradePro.`,
    ``,
    `## Dados do curso`,
    `- **Curso:** ${courseName}`,
    `- **Instituição:** ${inst}`,
    `- **Duração padrão:** ${periods} períodos`,
    ``,
    `## Regras de conversão`,
    `1. Extraia TODAS as disciplinas das fontes que eu enviar abaixo (PDF, HTML, print do portal do aluno, tabela de horários ou texto colado).`,
    `2. Para cada disciplina em \`courses\`:`,
    `   - \`code\`: código único em maiúsculas sem espaços (ex.: \`MAT101\`, \`MAC118\`). Se a fonte não tiver código, crie um código curto padronizado (ex.: \`DSC01\`).`,
    `   - \`name\`: nome completo da disciplina.`,
    `   - \`recommendedPeriod\`: número inteiro do período recomendado (1 a ${periods}).`,
    `   - \`credits\`: objeto \`{ "total": N, "theory": T, "practice": P }\` (se só houver carga horária em horas, use horas/15 como créditos aproximados).`,
    `   - \`category\`: \`"obrigatoria"\` para disciplinas obrigatórias; \`"restrita"\`, \`"condicionada"\` ou \`"livre"\` para optativas/eletivas.`,
    `   - \`isElectiveSlot\`: use \`true\` APENAS para vagas genéricas previstas na grade (ex.: \`"code": "OPT-1"\`, \`"name": "Eletiva I"\`). Para disciplinas optativas reais listadas no catálogo do curso, omita ou use \`false\` (o GradePro guarda elas automaticamente na gaveta de Eletivas sem poluir o Fluxograma!).`,
    `   - \`prerequisites\` e \`corequisites\`: listas de códigos \`code\` exatamente iguais aos de \`courses\`.`,
    `   - \`difficulty\`: estimativa inicial de \`0.5\` a \`5.0\` em passos de \`0.5\` (padrão \`3.0\`).`,
    `3. Para turmas/horários em \`classOffers\` (se eu enviar quadro de horários; se eu NÃO enviar horários, devolva \`"classOffers": []\`):`,
    `   - \`courseCode\`: código exato da disciplina em \`courses\`.`,
    `   - \`name\`: código/nome da turma (ex.: \`T1\`, \`EL1\`, \`A\`).`,
    `   - \`professor\`: nome do docente (opcional).`,
    `   - \`schedule\`: horários no formato \`"SEG 08-10, QUA 08-10, SEX 13-15 (Lab)"\` usando os dias \`SEG\`, \`TER\`, \`QUA\`, \`QUI\`, \`SEX\`, \`SAB\` e tipo opcional \`(Teórica)\`, \`(Prática)\` ou \`(Lab)\`.`,
    `4. **Retorne APENAS um único bloco JSON válido** (sem comentários dentro do JSON e sem truncar matérias), seguindo exatamente este formato:`,
    ``,
    '```json',
    exampleJson,
    '```',
    ``,
    `---`,
    `Abaixo estão as fontes (grade curricular / pré-requisitos / horários) do curso:`,
    `[COLE OU ANEXE AQUI SUAS FONTES — PDF, PRINT, HTML OU TEXTO]`,
  ].join('\n');
}

/**
 * Generates an instructive prompt for AI (ChatGPT / Gemini / Claude / AGY)
 * to convert schedule tables, PDFs, or screenshots into a { courses, classOffers }
 * batch JSON ready to import into the active course.
 */
export function generateBatchImportPrompt(
  state: AppState,
  catalog?: CourseCatalog
): string {
  const courseName = catalog?.name || 'Curso Atual';
  const inst = catalog?.institution || 'Universidade';
  const periods = catalog?.totalPeriods && catalog.totalPeriods > 0 ? catalog.totalPeriods : 8;

  const prioritized = [...state.courses].sort((a, b) => {
    const statusWeight = (s: Course['status']) =>
      s === 'pendente' ? 0 : s === 'cursando' ? 1 : 2;
    const sw = statusWeight(a.status) - statusWeight(b.status);
    if (sw !== 0) return sw;
    const catWeight = (cat: CourseCategory) => (cat === 'obrigatoria' ? 0 : 1);
    const cw = catWeight(a.category) - catWeight(b.category);
    if (cw !== 0) return cw;
    return a.recommendedPeriod - b.recommendedPeriod || a.code.localeCompare(b.code);
  });

  const shown = prioritized.slice(0, 100);
  const codeLines = shown.map(
    (c) => `- \`${c.code}\`: ${c.name} (${c.recommendedPeriod}º per., ${c.credits.total} cr)`
  );
  if (prioritized.length > shown.length) {
    codeLines.push(
      `- ... (+${prioritized.length - shown.length} outras disciplinas já cadastradas no curso)`
    );
  }

  const exampleBatchJson = JSON.stringify(
    {
      courses: [
        {
          code: 'MAT999',
          name: 'Disciplina Nova ou Atualizada (opcional)',
          recommendedPeriod: 3,
          credits: [4, 4, 0],
          category: 'obrigatoria',
          prerequisites: ['MAT101'],
          difficulty: 3.5,
        },
      ],
      classOffers: [
        {
          courseCode: shown[0]?.code ?? 'MAT101',
          name: 'Turma A',
          professor: 'Prof. Nome (opcional)',
          difficultyOverride: null,
          schedule: 'TER 10-12, QUI 10-12, SEX 13-15 (Lab)',
        },
      ],
    },
    null,
    2
  );

  return [
    `Você é um assistente que converte quadros de horários, ementas, prints ou PDFs universitários em JSON pronto para importar no GradePro.`,
    ``,
    `## Curso ativo no GradePro`,
    `- **Curso:** ${courseName} (${inst} · ${periods} períodos)`,
    `- **Códigos já existentes (use exatamente o mesmo \`courseCode\` ao gerar turmas):**`,
    ...codeLines,
    ``,
    `## Como responder`,
    `1. **Se eu enviei apenas horários/turmas de matérias que já existem acima:** deixe \`"courses": []\` e preencha apenas \`"classOffers"\`.`,
    `2. **Se eu enviei matérias novas ou pré-requisitos atualizados:** preencha \`"courses"\` (com \`code\`, \`name\`, \`recommendedPeriod\`, \`credits: [total, teorica, pratica]\`, \`category: "obrigatoria" | "restrita" | "livre"\`, \`prerequisites\`, \`difficulty\`) e as respectivas turmas em \`"classOffers"\`.`,
    `3. **Horários em \`schedule\`:** use texto simples no formato \`"SEG 08-10, QUA 08-10, SEX 13-15 (Lab)"\` com os dias \`SEG\`, \`TER\`, \`QUA\`, \`QUI\`, \`SEX\`, \`SAB\` e tipo opcional \`(Teórica)\`, \`(Prática)\` ou \`(Lab)\`.`,
    `4. **Retorne APENAS um bloco \`\`\`json válido** exatamente neste modelo (sem texto cortado nem comentários):`,
    ``,
    '```json',
    exampleBatchJson,
    '```',
    ``,
    `---`,
    `[COLE OU ANEXE AQUI O PDF, PRINT, HTML OU TEXTO DOS HORÁRIOS / MATÉRIAS]`,
  ].join('\n');
}
