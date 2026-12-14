// Backwards-compatible facade over the decoupled course catalogs in ./catalogs/
export {
  CURRENT_OFFERS_SEED_VERSION,
  LEGACY_OFFER_REMAP,
  LEGACY_SEED_OFFER_IDS,
  UFRJ_ENG_ELETRONICA_ID,
  createUfrjEngEletronicaClassOffers as createDefaultClassOffers,
  createUfrjEngEletronicaCourses as createDefaultCourses,
  createUfrjEngEletronicaScenarios as createDefaultScenarios,
  createUfrjEngEletronicaState as createDefaultState,
} from './catalogs/ufrj-eng-eletronica';
