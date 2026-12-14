import { describe, expect, it } from 'vitest';
import {
  CURRENT_OFFERS_SEED_VERSION,
  LEGACY_SEED_OFFER_IDS,
  createDefaultClassOffers,
  createDefaultCourses,
  createDefaultState,
} from '../../data/defaultCurriculum';
import type { AppState } from '../../types';
import { findInternalOverlaps } from '../slotParser';
import { migrateAppState } from '../storage';

describe('default mural offers & safe migration', () => {
  it('seeds exactly 53 mural offers across 44 existing courses with no professor/notes and no internal overlaps', () => {
    const courses = createDefaultCourses();
    const courseCodes = new Set(courses.map((c) => c.code));
    const offers = createDefaultClassOffers();

    expect(offers).toHaveLength(53);

    const distinctOfferCourses = new Set(offers.map((o) => o.courseCode));
    expect(distinctOfferCourses.size).toBe(44);

    const seenIds = new Set<string>();
    for (const offer of offers) {
      expect(seenIds.has(offer.id)).toBe(false);
      seenIds.add(offer.id);

      expect(courseCodes.has(offer.courseCode)).toBe(true);
      expect(offer.active).toBe(true);
      expect(offer.professor).toBeUndefined();
      expect(offer.notes).toBeUndefined();
      expect(offer.slots.length).toBeGreaterThan(0);

      for (const slot of offer.slots) {
        expect(slot.startMinutes).toBeLessThan(slot.endMinutes);
        expect(slot.type === 'Teórica' || slot.type === 'Prática').toBe(true);
      }

      expect(findInternalOverlaps(offer.slots)).toHaveLength(0);
    }
  });

  it('preserves contiguous Teórica and Prática blocks on the same day as separate slots', () => {
    const offers = createDefaultClassOffers();
    const byId = new Map(offers.map((o) => [o.id, o]));

    const eel350 = byId.get('ufrj-2026-2-eel350-unica')!;
    expect(eel350.slots).toHaveLength(3);
    expect(eel350.slots[0]).toMatchObject({
      day: 'QUA',
      startMinutes: 12 * 60,
      endMinutes: 13 * 60,
      type: 'Prática',
    });
    expect(eel350.slots[1]).toMatchObject({
      day: 'QUA',
      startMinutes: 13 * 60,
      endMinutes: 15 * 60,
      type: 'Teórica',
    });

    const eel580 = byId.get('ufrj-2026-2-eel580-unica')!;
    expect(eel580.slots[1]).toMatchObject({
      day: 'QUI',
      startMinutes: 12 * 60,
      endMinutes: 13 * 60,
      type: 'Prática',
    });
    expect(eel580.slots[2]).toMatchObject({
      day: 'QUI',
      startMinutes: 13 * 60,
      endMinutes: 15 * 60,
      type: 'Teórica',
    });

    const eel420 = byId.get('ufrj-2026-2-eel420-unica')!;
    expect(eel420.slots[0]).toMatchObject({
      day: 'TER',
      startMinutes: 10 * 60,
      endMinutes: 12 * 60,
      type: 'Teórica',
    });
    expect(eel420.slots[1]).toMatchObject({
      day: 'TER',
      startMinutes: 12 * 60,
      endMinutes: 13 * 60,
      type: 'Prática',
    });
  });

  it('migrates legacy v1 localStorage state idempotently without losing user progress or custom offers', () => {
    const base = createDefaultState(false);

    // Simulate legacy v1 state (no offersSeedVersion, user marked EEL410 concluida, added custom scenario & custom offer)
    const legacyState: AppState = {
      ...base,
      offersSeedVersion: undefined,
      courses: base.courses.map((c) =>
        c.code === 'EEL410' ? { ...c, status: 'concluida' } : c
      ),
      classOffers: [
        {
          id: 'offer-eel410-a',
          courseCode: 'EEL410',
          name: 'Turma A (EL1)',
          professor: 'Prof. Antigo',
          active: true,
          slots: [
            { id: 'old-1', day: 'TER', startMinutes: 600, endMinutes: 720, type: 'Teórica' },
          ],
        },
        {
          id: 'user-custom-offer',
          courseCode: 'OPT-RG1-1',
          name: 'Turma Personalizada do Usuário',
          active: true,
          slots: [
            { id: 'usr-1', day: 'SEX', startMinutes: 600, endMinutes: 720, type: 'Teórica' },
          ],
        },
      ],
      scenarios: [
        {
          id: 'user-scenario',
          name: 'Meu Plano Personalizado',
          semesters: [
            {
              id: 'user-sem-1',
              label: '2027.1 (5º Período)',
              termCode: '2027.1',
              periodNumber: 5,
              selectedCourses: [{ courseCode: 'EEL410', classOfferId: 'offer-eel410-a' }],
              blockedSlots: [],
            },
          ],
        },
      ],
      activeScenarioId: 'user-scenario',
    };

    const migratedOnce = migrateAppState(legacyState);
    expect(migratedOnce.offersSeedVersion).toBe(CURRENT_OFFERS_SEED_VERSION);

    // Preserved user course status and custom scenario
    expect(migratedOnce.courses.find((c) => c.code === 'EEL410')?.status).toBe('concluida');
    expect(migratedOnce.scenarios).toHaveLength(1);
    expect(migratedOnce.scenarios[0].name).toBe('Meu Plano Personalizado');

    // Remapped legacy offer ID to canonical university term offer ID
    expect(migratedOnce.scenarios[0].semesters[0].selectedCourses[0].classOfferId).toBe(
      'ufrj-2026-2-eel410-el1'
    );

    // Removed legacy seed offer, kept user custom offer, added 53 mural offers => 54 total
    const offerIds = new Set(migratedOnce.classOffers.map((o) => o.id));
    for (const legacyId of LEGACY_SEED_OFFER_IDS) {
      expect(offerIds.has(legacyId)).toBe(false);
    }
    expect(offerIds.has('user-custom-offer')).toBe(true);
    expect(migratedOnce.classOffers).toHaveLength(54);

    // Idempotent second run
    const migratedTwice = migrateAppState(migratedOnce);
    expect(migratedTwice).toBe(migratedOnce);
    expect(migratedTwice.classOffers).toHaveLength(54);
  });
});
