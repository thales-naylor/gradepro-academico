import { describe, expect, it } from 'vitest';
import type { CourseCatalog } from '../../types';
import { buildCourseSubmissionPackage } from '../courseSubmission';

const sampleCatalog: CourseCatalog = {
  id: 'uff-nutricao',
  name: 'Nutrição',
  shortName: 'Nutrição (UFF)',
  institution: 'UFF',
  totalPeriods: 10,
  isBuiltIn: false,
  courses: [
    {
      id: 'MMO00047',
      code: 'MMO00047',
      name: 'Anatomia IV',
      recommendedPeriod: 1,
      credits: { total: 4, theory: 2, practice: 2 },
      category: 'obrigatoria',
      prerequisites: [],
      corequisites: [],
      status: 'pendente',
      difficulty: 4,
    },
    {
      id: 'MNS00042',
      code: 'MNS00042',
      name: 'Alimentação Escolar',
      recommendedPeriod: 6,
      credits: { total: 2, theory: 2, practice: 0 },
      category: 'restrita',
      prerequisites: [],
      corequisites: [],
      status: 'pendente',
      difficulty: 2.5,
    },
  ],
  classOffers: [
    {
      id: 'off-1',
      courseCode: 'MMO00047',
      name: 'N1/NA',
      active: true,
      slots: [
        { id: 's1', day: 'SEX', startMinutes: 540, endMinutes: 660, type: 'Teórica' },
        { id: 's2', day: 'SEX', startMinutes: 660, endMinutes: 780, type: 'Prática' },
      ],
    },
  ],
};

describe('Community GitHub course submission package', () => {
  it('embeds small course JSON directly in the GitHub issue URL', () => {
    const pkg = buildCourseSubmissionPackage({
      catalog: sampleCatalog,
      termLabel: '2026.2',
      maxCreditsLimit: 32,
    });

    expect(pkg.jsonEmbeddedInUrl).toBe(true);
    expect(pkg.issueUrl).toContain('github.com/thales-naylor/gradepro-academico/issues/new');
    expect(pkg.issueUrl).toContain('course-submission');
    expect(pkg.stats).toEqual({
      mandatoryCount: 1,
      electiveCatalogCount: 1,
      offersCount: 1,
    });
    expect(pkg.payload.classOffers[0].schedule).toBe('SEX 09-11, SEX 11-13 (Prática)');
  });

  it('falls back to clipboard/attachment instructions when course JSON exceeds safe URL size', () => {
    const hugeCatalog: CourseCatalog = {
      ...sampleCatalog,
      courses: Array.from({ length: 120 }, (_, i) => ({
        id: `MAT${i + 1}`,
        code: `MAT${i + 1}`,
        name: `Disciplina Exemplo Muito Longa Numero ${i + 1}`,
        recommendedPeriod: (i % 8) + 1,
        credits: { total: 4, theory: 4, practice: 0 },
        category: i < 60 ? 'obrigatoria' : 'restrita',
        prerequisites: [],
        corequisites: [],
        status: 'pendente',
        difficulty: 3,
      })),
    };

    const pkg = buildCourseSubmissionPackage({ catalog: hugeCatalog });
    expect(pkg.jsonEmbeddedInUrl).toBe(false);
    expect(pkg.issueUrl.length).toBeLessThan(2000);
    expect(pkg.stats.mandatoryCount).toBe(60);
    expect(pkg.stats.electiveCatalogCount).toBe(60);
  });
});
