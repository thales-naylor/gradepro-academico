import { beforeEach, describe, expect, it } from 'vitest';
import {
  CC_CONTACT_EMAIL,
  PRIMARY_CONTACT_EMAIL,
  buildDefaultCourseRequestMessage,
  buildGmailComposeUrl,
  buildMailtoUrl,
  checkContactSpamLimit,
  recordContactSubmission,
  validateSenderEmail,
} from '../contactForm';
import { matchesSearch, normalizeSearchText } from '../searchUtils';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Accent-insensitive search utilities', () => {
  it('strips Portuguese diacritics and matches multi-token queries', () => {
    expect(normalizeSearchText('Nutrição Clínica III')).toBe('nutricao clinica iii');
    expect(matchesSearch('nutricao', 'Nutrição', 'UFF')).toBe(true);
    expect(matchesSearch('eletronica ufrj', 'Engenharia Eletrônica e de Computação', 'UFRJ')).toBe(
      true
    );
    expect(matchesSearch('calculo diferencial', 'MAC238', 'Cálculo Diferencial III')).toBe(true);
    expect(matchesSearch('mecanica', 'Engenharia Eletrônica', 'UFRJ')).toBe(false);
  });
});

describe('Contact form email validation, CC routing & anti-spam', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it('validates real emails and blocks malformed or disposable domains', () => {
    expect(validateSenderEmail('aluno@id.uff.br').valid).toBe(true);
    expect(validateSenderEmail('Maria.Silva@gmail.com').normalized).toBe('maria.silva@gmail.com');
    expect(validateSenderEmail('invalido').valid).toBe(false);
    expect(validateSenderEmail('bot@mailinator.com').valid).toBe(false);
    expect(validateSenderEmail('spam@yopmail.com').valid).toBe(false);
  });

  it('enforces cooldown and per-sender daily anti-spam limits', () => {
    const t0 = 1_700_000_000_000;
    expect(checkContactSpamLimit('aluno@ufrj.br', t0).allowed).toBe(true);

    recordContactSubmission('aluno@ufrj.br', t0);
    // Immediate repeat blocked by 3-min cooldown
    const tooSoon = checkContactSpamLimit('aluno@ufrj.br', t0 + 30_000);
    expect(tooSoon.allowed).toBe(false);
    expect(tooSoon.waitSeconds).toBeGreaterThan(100);

    // Allowed after cooldown
    expect(checkContactSpamLimit('aluno@ufrj.br', t0 + 4 * 60_000).allowed).toBe(true);

    // After 3 sends in 24h from the same sender, blocked
    recordContactSubmission('aluno@ufrj.br', t0 + 4 * 60_000);
    recordContactSubmission('aluno@ufrj.br', t0 + 10 * 60_000);
    const overLimit = checkContactSpamLimit('aluno@ufrj.br', t0 + 20 * 60_000);
    expect(overLimit.allowed).toBe(false);
  });

  it('builds Gmail and mailto links addressed to primary email with CC', () => {
    const msg = buildDefaultCourseRequestMessage('Direito', 'UFRJ');
    expect(msg).toContain('Direito (UFRJ)');
    expect(msg).toContain('anexo');

    const gmail = buildGmailComposeUrl({ subject: 'Teste', body: msg });
    expect(gmail).toContain(encodeURIComponent(PRIMARY_CONTACT_EMAIL));
    expect(gmail).toContain(encodeURIComponent(CC_CONTACT_EMAIL));

    const mailto = buildMailtoUrl({ subject: 'Teste', body: msg });
    expect(mailto).toContain(`mailto:${PRIMARY_CONTACT_EMAIL}`);
    expect(mailto).toContain(encodeURIComponent(CC_CONTACT_EMAIL));
  });
});
