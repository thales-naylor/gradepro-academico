import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  extractAttachmentJsonUrls,
  extractCourseJsonFromText,
  formatValidationMarkdown,
  registerCourseIntoRepo,
  validateAndNormalizeSubmission,
} from '../register-course.mjs';

describe('register-course.mjs official catalog automation', () => {
  it('extracts JSON from Markdown issue bodies and GitHub attachment URLs', () => {
    const issueBody = [
      '### Pedido de Novo Curso',
      'Segue o JSON:',
      '```json',
      JSON.stringify({
        name: 'Nutrição',
        institution: 'UFF',
        totalPeriods: 10,
        courses: [
          {
            code: 'MMO00047',
            name: 'Anatomia IV',
            recommendedPeriod: 1,
            credits: { total: 4, theory: 2, practice: 2 },
            category: 'obrigatoria',
            prerequisites: [],
            corequisites: [],
            difficulty: 4,
          },
        ],
        classOffers: [
          {
            courseCode: 'MMO00047',
            name: 'N1/NA',
            schedule: 'SEX 09-11 (Teórica), SEX 11-13 (Prática)',
          },
        ],
      }),
      '```',
    ].join('\n');

    const extracted = extractCourseJsonFromText(issueBody);
    expect(extracted.ok).toBe(true);

    const validated = validateAndNormalizeSubmission(extracted.data);
    expect(validated.ok).toBe(true);
    expect(validated.data.universityId).toBe('uff');
    expect(validated.data.courseId).toBe('uff-nutricao');
    expect(validated.data.stats.mandatoryCount).toBe(1);
    expect(validated.data.stats.offersCount).toBe(1);

    const md = formatValidationMarkdown(validated);
    expect(md).toContain('/approve');
    expect(md).toContain('uff-nutricao');

    const attachmentBody =
      'Anexei o curso aqui: [curso.json](https://github.com/user-attachments/files/123456/nutricao.json)';
    expect(extractAttachmentJsonUrls(attachmentBody)).toEqual([
      'https://github.com/user-attachments/files/123456/nutricao.json',
    ]);

    // Also supports bare JSON pasted directly in an issue body without ```json fences
    const unfencedIssueBody = [
      '### Solicitação de Novo Curso',
      '- Curso: Nutrição',
      '',
      JSON.stringify({
        name: 'Nutrição',
        institution: 'UFF',
        totalPeriods: 10,
        courses: [
          {
            code: 'MMO00047',
            name: 'Anatomia IV',
            recommendedPeriod: 1,
            credits: { total: 4, theory: 2, practice: 2 },
            category: 'obrigatoria',
            prerequisites: [],
            corequisites: [],
            difficulty: 4,
          },
        ],
      }),
    ].join('\n');
    const unfencedExtracted = extractCourseJsonFromText(unfencedIssueBody);
    expect(unfencedExtracted.ok).toBe(true);
    expect(unfencedExtracted.data.name).toBe('Nutrição');
  });

  it('writes normalized university JSON files and merges multiple courses cleanly', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gradepro-reg-'));
    try {
      const course1 = validateAndNormalizeSubmission({
        name: 'Nutrição',
        institution: 'UFF',
        totalPeriods: 10,
        courses: [
          {
            code: 'MMO00047',
            name: 'Anatomia IV',
            recommendedPeriod: 1,
            credits: [4, 2, 2],
            category: 'obrigatoria',
            prerequisites: [],
            corequisites: [],
            difficulty: 4,
          },
        ],
        classOffers: [{ courseCode: 'MMO00047', name: 'N1', schedule: 'SEX 09-11' }],
      });
      expect(course1.ok).toBe(true);
      registerCourseIntoRepo(course1.data, { universitiesDir: tmpDir });

      const course2 = validateAndNormalizeSubmission({
        name: 'Medicina',
        institution: 'UFF',
        totalPeriods: 12,
        courses: [
          {
            code: 'MMO00099',
            name: 'Clínica Médica',
            recommendedPeriod: 5,
            credits: [6, 4, 2],
            category: 'obrigatoria',
            prerequisites: [],
            corequisites: [],
            difficulty: 4.5,
          },
        ],
        classOffers: [{ courseCode: 'MMO00099', name: 'M1', schedule: 'TER 08-12' }],
      });
      expect(course2.ok).toBe(true);
      registerCourseIntoRepo(course2.data, { universitiesDir: tmpDir });

      const uniMeta = JSON.parse(
        fs.readFileSync(path.join(tmpDir, 'uff', 'university.json'), 'utf8')
      );
      const subjects = JSON.parse(
        fs.readFileSync(path.join(tmpDir, 'uff', 'subjects.json'), 'utf8')
      );
      const offers = JSON.parse(
        fs.readFileSync(path.join(tmpDir, 'uff', 'offers', '2026-2.json'), 'utf8')
      );

      expect(uniMeta.courses.map((c) => c.id)).toEqual(['uff-nutricao', 'uff-medicina']);
      expect(Object.keys(subjects).sort()).toEqual(['MMO00047', 'MMO00099']);
      expect(offers).toHaveLength(2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
