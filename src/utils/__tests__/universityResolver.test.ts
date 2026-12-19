import { describe, expect, it } from 'vitest';
import {
  buildUniversityElective,
  deduplicateOffers,
  loadUniversityWideCatalog,
  findBuiltInCurriculumById,
  getUniversity,
  getUniversityOffers,
  getUniversitySubjects,
  isBuiltInCurriculumLoaded,
  loadBuiltInCurriculum,
  resolveCurriculum,
  splitLargeElectiveSlot,
  resolveCurriculumFromRawData,
} from '../../data/universities/resolver';
import type { UserProfileData } from '../../types';
import { parseBatchCatalogImport } from '../aiExportImport';
import { hydrateAppStateFromProfile } from '../storage';

describe('normalized university data layer & resolveCurriculum', () => {
  it('resolves UFRJ Engenharia Eletrônica (ufrj-eel) by joining university, subjects, curricula, and term offers', () => {
    const uni = getUniversity('ufrj');
    expect(uni).not.toBeNull();
    expect(uni?.id).toBe('ufrj');
    expect(uni?.currentTerm).toBe('2026-2');

    const subjects = getUniversitySubjects('ufrj');
    expect(Object.keys(subjects)).toHaveLength(54);
    expect(subjects.MAC118).toMatchObject({
      code: 'MAC118',
      name: 'Cálculo I',
      credits: [6, 6, 0],
    });

    const resolved = resolveCurriculum('ufrj', 'ufrj-eel', '2026-2');
    expect(resolved.id).toBe('ufrj-eel');
    expect(resolved.sigaOid).toBe('AD403453-92A4-F799-108D-AD9C754FD6A7');
    expect(resolved.totalCredits).toBe(237);
    // 2 slots condicionados de 12 cr viram 3 blocos de 4 cr cada
    expect(resolved.courses).toHaveLength(58);
    expect(resolved.classOffers).toHaveLength(53);

    // Preserves updated FIM240 prerequisite (only FIM230, no MAC238)
    expect(resolved.courses.find((c) => c.code === 'FIM240')?.prerequisites).toEqual(['FIM230']);
    // Preserves contiguous slots parsed from schedule strings
    const eel270El1 = resolved.classOffers.find((o) => o.id === 'ufrj-2026-2-eel270-el1');
    expect(eel270El1?.slots).toHaveLength(3);
    expect(eel270El1?.slots[2].type).toBe('Prática');
  });

  it('allows multiple UFRJ courses to share subjects.json & offers without duplication and deduplicates (courseCode, name)', () => {
    const uni = getUniversity('ufrj')!;
    const subjects = getUniversitySubjects('ufrj');
    const rawOffers = [
      ...getUniversityOffers('ufrj', '2026-2'),
      // Duplicate of MAC118 Turma Única that must be deduplicated
      {
        id: 'ufrj-2026-2-mac118-dup',
        courseCode: 'MAC118',
        name: 'Turma Única',
        schedule: 'SEG 08-10',
      },
    ];

    expect(deduplicateOffers(rawOffers)).toHaveLength(53);

    const mockSecondCourse = resolveCurriculumFromRawData(
      uni,
      subjects,
      {
        id: 'ufrj-fisica-demo',
        name: 'Física (Demo)',
        totalPeriods: 8,
        maxCreditsPerTerm: 32,
        curriculum: [
          {
            courseCode: 'MAC118',
            recommendedPeriod: 1,
            category: 'obrigatoria',
            prerequisites: [],
            corequisites: [],
          },
          {
            courseCode: 'FIT112',
            recommendedPeriod: 1,
            category: 'obrigatoria',
            prerequisites: [],
            corequisites: [],
          },
        ],
      },
      rawOffers,
      '2026-2'
    );

    expect(mockSecondCourse.courses).toHaveLength(2);
    expect(mockSecondCourse.courses[0].name).toBe('Cálculo I');
    // Only offers for MAC118 and FIT112 are joined into this course (no EEL offers leaked)
    expect(mockSecondCourse.classOffers.map((o) => o.courseCode).sort()).toEqual([
      'FIT112',
      'MAC118',
    ]);
  });

  it('losslessly migrates v2 user profiles (ufrj-eng-eletronica + mural-* offer overrides & difficultyOverride)', () => {
    const legacyProfile: UserProfileData = {
      schemaVersion: 2,
      catalogId: 'ufrj-eng-eletronica',
      updatedAt: '2026-12-01T00:00:00.000Z',
      courseStatuses: { EEL410: 'cursando', MAC118: 'concluida', 'OPT-COND-8': 'concluida' },
      courseDifficulties: { EEL410: 4.5, MAC118: 3.5 },
      courseOverrides: {},
      customCourses: [],
      deletedCourseCodes: [],
      classOfferOverrides: {
        'mural-eel410-el1': {
          id: 'mural-eel410-el1',
          courseCode: 'EEL410',
          name: 'EL1',
          professor: 'Prof. Personalizado',
          difficultyOverride: 5,
          active: true,
          slots: [
            { id: 's1', day: 'TER', startMinutes: 480, endMinutes: 600, type: 'Prática' },
          ],
        },
      },
      customClassOffers: [],
      deletedOfferIds: [],
      scenarios: [
        {
          id: 'sc-1',
          name: 'Meu Plano',
          semesters: [
            {
              id: 'sem-1',
              label: '2027.1 (5º Período)',
              termCode: '2027.1',
              periodNumber: 5,
              selectedCourses: [{ courseCode: 'EEL410', classOfferId: 'mural-eel410-el1' }],
              blockedSlots: [],
            },
          ],
        },
      ],
      activeScenarioId: 'sc-1',
      settings: {
        currentPeriod: 4,
        currentSemesterLabel: '2026.2',
        maxCreditsWarning: 26,
        maxCreditsLimit: 32,
        theme: 'dark',
        showSaturday: false,
      },
    };

    const hydrated = hydrateAppStateFromProfile(legacyProfile);
    // Slot grande salvo como concluido continua concluido em todos os blocos
    expect(hydrated.courses.filter((c) => c.code.startsWith('OPT-COND-8')).map((c) => c.status)).toEqual([
      'concluida',
      'concluida',
      'concluida',
    ]);
    expect(hydrated.catalogId).toBe('ufrj-eel');
    expect(hydrated.courses.find((c) => c.code === 'EEL410')).toMatchObject({
      status: 'cursando',
      difficulty: 4.5,
    });
    // Offer override + professor + difficultyOverride preserved under new canonical ID
    const migratedOffer = hydrated.classOffers.find((o) => o.id === 'ufrj-2026-2-eel410-el1');
    expect(migratedOffer).toMatchObject({
      professor: 'Prof. Personalizado',
      difficultyOverride: 5,
    });
    // Scenario selection remapped to canonical ID
    expect(hydrated.scenarios[0].semesters[0].selectedCourses[0].classOfferId).toBe(
      'ufrj-2026-2-eel410-el1'
    );
  });

  it('supports batch import in BOTH flat { courses, classOffers } and normalized { subjects, curriculum, offers } formats', () => {
    const normalizedBatch = parseBatchCatalogImport(
      JSON.stringify({
        name: 'Ciência da Computação',
        institution: 'UFRJ',
        subjects: {
          ICP121: { code: 'ICP121', name: 'Computação I', credits: [4, 4, 0], defaultDifficulty: 2.5 },
        },
        curriculum: [
          {
            courseCode: 'ICP121',
            recommendedPeriod: 1,
            category: 'obrigatoria',
            prerequisites: [],
            corequisites: [],
          },
        ],
        offers: [
          {
            id: 'ufrj-2026-2-icp121-t1',
            courseCode: 'ICP121',
            name: 'T1',
            schedule: 'SEG 10-12, QUA 10-12',
          },
        ],
      })
    );

    expect(normalizedBatch.ok).toBe(true);
    if (normalizedBatch.ok) {
      expect(normalizedBatch.data.courses).toHaveLength(1);
      expect(normalizedBatch.data.courses[0]).toMatchObject({
        code: 'ICP121',
        name: 'Computação I',
        difficulty: 2.5,
      });
      expect(normalizedBatch.data.classOffers).toHaveLength(1);
      expect(normalizedBatch.data.classOffers[0].slots).toHaveLength(2);
    }
  });

  it('lazy-loads on-demand UFRJ curricula and their required subject shards', async () => {
    const courseId = 'ufrj-engenharia-civil';
    // Starts as lightweight metadata stub (not eagerly bundled)
    expect(isBuiltInCurriculumLoaded(courseId)).toBe(false);
    const stub = findBuiltInCurriculumById(courseId);
    expect(stub?.isStub).toBe(true);
    expect(stub?.courses).toHaveLength(0);

    // Loads curriculum + only the subject shards it uses
    const loaded = await loadBuiltInCurriculum(courseId);
    expect(loaded).not.toBeNull();
    expect(loaded?.isStub).toBeFalsy();
    expect(isBuiltInCurriculumLoaded(courseId)).toBe(true);
    expect((loaded?.courses.length ?? 0)).toBeGreaterThan(50);
    // Shares existing UFRJ core subjects & offers (e.g. MAC118) automatically without duplication
    expect(loaded?.courses.find((c) => c.code === 'MAC118')?.name).toBe('Cálculo I');
    // Also resolves subjects from on-demand prefix shards (name resolved, not raw code)
    const shardSubject = loaded?.courses.find((c) => c.code.startsWith('COC') || c.code.startsWith('EEC'));
    expect(shardSubject).toBeDefined();
    expect(shardSubject?.name).not.toBe(shardSubject?.code);
  });

  it('lazy-loads on-demand UFF curricula, subject shards and real 2026.2 class offers', async () => {
    const courseId = 'uff-ciencia-da-computacao';
    expect(isBuiltInCurriculumLoaded(courseId)).toBe(false);
    const loaded = await loadBuiltInCurriculum(courseId);
    expect(loaded).not.toBeNull();
    expect(loaded?.isStub).toBeFalsy();
    expect((loaded?.courses.length ?? 0)).toBeGreaterThan(30);
    expect((loaded?.classOffers.length ?? 0)).toBeGreaterThan(10);
    // UFF has no fixed institutional 32-credit cap (0 = unlimited)
    expect(loaded?.defaultSettings?.maxCreditsLimit).toBe(0);
  });

  it('pools class offers from 1-to-1 course-specific equivalentCodes as OR options', () => {
    const uni = getUniversity('ufrj')!;
    const subjects = getUniversitySubjects('ufrj');
    const resolved = resolveCurriculumFromRawData(
      uni,
      subjects,
      {
        id: 'ufrj-equiv-demo',
        name: 'Demo Equivalências',
        totalPeriods: 8,
        maxCreditsPerTerm: 32,
        curriculum: [
          {
            courseCode: 'MAE125',
            recommendedPeriod: 2,
            category: 'obrigatoria',
            prerequisites: [],
            corequisites: [],
            equivalentCodes: ['MAC125', 'MAA122'],
          },
        ],
      },
      [
        { id: 'ufrj-2026-2-mae125-el1', courseCode: 'MAE125', name: 'EL1', schedule: 'SEG 10-12' },
        { id: 'ufrj-2026-2-mac125-un1', courseCode: 'MAC125', name: 'UN1', schedule: 'TER 08-10', difficultyOverride: 2.5 },
        { id: 'ufrj-2026-2-other-t1', courseCode: 'FIT112', name: 'T1', schedule: 'QUA 08-10' },
      ],
      '2026-2'
    );

    expect(resolved.courses[0].equivalentCodes).toEqual(['MAC125', 'MAA122']);
    expect(resolved.classOffers).toHaveLength(2);
    const equivOffer = resolved.classOffers.find((o) => o.sourceCourseCode === 'MAC125');
    expect(equivOffer).toMatchObject({
      courseCode: 'MAE125',
      sourceCourseCode: 'MAC125',
      name: 'UN1 (Equiv. MAC125)',
      difficultyOverride: 2.5,
    });
  });

  it('lazy-loads on-demand PUC-Rio curricula and subject shards', async () => {
    const courseId = 'puc-rio-ciencia-da-computacao';
    expect(isBuiltInCurriculumLoaded(courseId)).toBe(false);
    const loaded = await loadBuiltInCurriculum(courseId);
    expect(loaded).not.toBeNull();
    expect(loaded?.isStub).toBeFalsy();
    expect((loaded?.courses.length ?? 0)).toBeGreaterThan(40);
    expect(loaded?.defaultSettings?.maxCreditsLimit).toBe(0);

    // Optative group members (INF0400 -> INF1407 ...) become real restricted electives with offers
    const restricted = loaded?.courses.filter((c) => c.category === 'restrita' && !c.isElectiveSlot) ?? [];
    expect(restricted.some((c) => c.code === 'INF1407')).toBe(true);
    expect(getUniversity('puc-rio')?.currentTerm).toBe('2027-1');
    expect((loaded?.classOffers.length ?? 0)).toBeGreaterThan(50);
    const offer = loaded?.classOffers.find((o) => o.slots.length > 0);
    expect(offer?.slots[0].startMinutes).toBeGreaterThanOrEqual(7 * 60);
  });

  it('builds any PUC-Rio subject (even from another course) as a free elective with its offers', async () => {
    const data = await loadUniversityWideCatalog('puc-rio');
    expect(Object.keys(data?.subjects ?? {}).length).toBeGreaterThan(2000);

    // LET1271 (Mandarim Básico I) belongs to no curriculum we ship
    const built = buildUniversityElective('puc-rio', 'LET1271', 3);
    expect(built?.course).toMatchObject({ code: 'LET1271', category: 'livre', inStudentPlan: true, recommendedPeriod: 3 });
    expect(built?.classOffers.length).toBeGreaterThan(0);
    expect(built?.classOffers.every((o) => o.courseCode === 'LET1271')).toBe(true);
    expect(buildUniversityElective('puc-rio', 'XXX9999', 1)).toBeNull();
  });
});

describe('universidades importadas automaticamente (Unicamp, USP, SIGAA)', () => {
  const cases: Array<{ uni: string; term: string; course: RegExp; code: string }> = [
    { uni: 'unicamp', term: '2027-1', course: /^Ciência da Computação/, code: 'MC102' },
    { uni: 'usp', term: '2027-1', course: /^Bacharelado em Ciência da Computação \(/, code: 'MAC0110' },
    { uni: 'unb', term: '2027-1', course: /^Administração/, code: 'ADM0023' },
    { uni: 'ufba', term: '2026-2', course: /^Matemática/, code: 'MATA01' },
  ];

  it.each(cases)('$uni: carrega um curso com obrigatórias, slots de optativa e turmas do período', async ({ uni, term, course, code }) => {
    const university = getUniversity(uni);
    expect(university?.currentTerm).toBe(term);
    const entry = university?.courses.find((c) => course.test(c.name));
    expect(entry, `curso ${course} em ${uni}`).toBeTruthy();

    const loaded = await loadBuiltInCurriculum(entry!.id);
    const obrig = loaded?.courses.filter((c) => c.category === 'obrigatoria') ?? [];
    expect(obrig.length).toBeGreaterThan(15);
    expect(obrig.every((c) => c.recommendedPeriod >= 1 && c.recommendedPeriod <= entry!.totalPeriods)).toBe(true);
    expect(loaded?.courses.some((c) => c.isElectiveSlot)).toBe(true);
    expect(loaded?.classOffers.length).toBeGreaterThan(10);
    expect(loaded?.classOffers.every((o) => o.slots.length > 0)).toBe(true);

    await loadUniversityWideCatalog(uni); // a gaveta "Outros cursos" carrega o catálogo antes de montar
    const built = buildUniversityElective(uni, code, 1);
    expect(built?.classOffers.length, `turmas de ${code}`).toBeGreaterThan(0);
  });
});

describe('splitLargeElectiveSlot', () => {
  const base = {
    id: 'ELL0900', code: 'ELL0900', name: 'Eletivas', recommendedPeriod: 8,
    credits: { total: 10, theory: 10, practice: 0 }, category: 'livre' as const,
    prerequisites: [], corequisites: [], status: 'pendente' as const, difficulty: 3, isElectiveSlot: true,
  };
  it('divide slots grandes em blocos de ~4 créditos mantendo o total e o código original no 1º', () => {
    const parts = splitLargeElectiveSlot(base);
    expect(parts.map((p) => p.credits.total)).toEqual([4, 4, 2]);
    expect(parts.map((p) => p.code)).toEqual(['ELL0900', 'ELL0900.2', 'ELL0900.3']);
    expect(parts[1].name).toBe('Eletivas (2/3)');
  });
  it('mantém slots pequenos intactos', () => {
    expect(splitLargeElectiveSlot({ ...base, credits: { total: 8, theory: 8, practice: 0 } })).toHaveLength(1);
  });
});
