import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  GitBranch,
  Mail,
  Search,
  Sparkles,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import { matchesSearch } from '../../utils/searchUtils';

/**
 * First-time guided onboarding screen:
 * 1. Choose your course (or create a new one with the universal AI prompt).
 * 2. Pick your current period (optionally pre-filling earlier periods as Concluída & current as Cursando).
 * 3. Enter the app straight into Step 1 (Fluxograma) with clear instructions.
 */
export const OnboardingScreen: React.FC = () => {
  const {
    state,
    catalogs,
    loadingCatalogId,
    activeCatalog,
    applyOnboardingSetup,
    skipOnboarding,
    openCatalogModal,
    openContactModal,
  } = useAppState();

  const [selectedCatalogId, setSelectedCatalogId] = useState<string>(activeCatalog.id);
  const [courseSearch, setCourseSearch] = useState('');
  const [institutionFilter, setInstitutionFilter] = useState<string>('all');
  const [currentPeriod, setCurrentPeriod] = useState<number>(() =>
    Math.max(1, Math.min(activeCatalog.totalPeriods || 10, state.settings.currentPeriod || 1))
  );
  const [currentSemesterLabel, setCurrentSemesterLabel] = useState<string>(
    state.settings.currentSemesterLabel || '2026.2'
  );
  const [autoFillIdealProgress, setAutoFillIdealProgress] = useState<boolean>(true);

  // When user creates a new custom course from onboarding, auto-select it!
  useEffect(() => {
    setSelectedCatalogId(activeCatalog.id);
  }, [activeCatalog.id]);

  const selectedCatalog =
    catalogs.find((c) => c.id === selectedCatalogId) ?? activeCatalog;
  const totalPeriods = Math.max(1, selectedCatalog.totalPeriods || 10);

  const institutions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of catalogs) {
      const key = (c.institution || 'Outra').trim();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [catalogs]);

  const filteredCatalogs = useMemo(() => {
    return catalogs.filter((cat) => {
      if (institutionFilter !== 'all' && cat.institution !== institutionFilter) return false;
      return matchesSearch(courseSearch, cat.name, cat.institution, cat.shortName);
    });
  }, [catalogs, institutionFilter, courseSearch]);

  useEffect(() => {
    if (currentPeriod > totalPeriods) {
      setCurrentPeriod(totalPeriods);
    }
  }, [currentPeriod, totalPeriods]);

  const periodsList = Array.from({ length: totalPeriods }, (_, i) => i + 1);

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    applyOnboardingSetup({
      catalogId: selectedCatalog.id,
      currentPeriod,
      currentSemesterLabel,
      autoFillIdealProgress,
    });
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl space-y-5">
        {/* Hero Header */}
        <div className="text-center space-y-2">
          <img
            src="./icon.svg"
            alt="GradePro"
            className="w-14 h-14 rounded-2xl shadow-md mx-auto"
          />
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Bem-vindo ao GradePro
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-lg mx-auto">
            Em 2 passos rápidos você configura sua situação atual e monta sua grade dos próximos períodos sem choques de horário.
          </p>

          {/* Visual 2-step flow preview */}
          <div className="pt-1 flex flex-wrap items-center justify-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <GitBranch className="w-3 h-3 text-indigo-500" />
              1. Ajustar matérias feitas
            </span>
            <span>→</span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <CalendarDays className="w-3 h-3 text-indigo-500" />
              2. Balancear semestres &amp; ver horários
            </span>
          </div>
        </div>

        {/* Main Setup Card */}
        <form
          onSubmit={handleStart}
          className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl overflow-hidden"
        >
          <div className="p-5 sm:p-6 space-y-6">
            {/* STEP A: COURSE SELECTION */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center">
                    1
                  </span>
                  Qual é o seu curso?
                </label>
                <span className="text-[11px] text-zinc-400 tabular-nums">
                  {filteredCatalogs.length} de {catalogs.length}
                </span>
              </div>

              {/* Search & Institution Filter (scales cleanly to dozens/hundreds of courses) */}
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={courseSearch}
                    onChange={(e) => setCourseSearch(e.target.value)}
                    placeholder="Buscar curso ou universidade..."
                    className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>

                {institutions.length >= 2 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    <button
                      type="button"
                      onClick={() => setInstitutionFilter('all')}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                        institutionFilter === 'all'
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-indigo-400'
                      }`}
                    >
                      Todas ({catalogs.length})
                    </button>
                    {institutions.map(([inst, count]) => (
                      <button
                        key={inst}
                        type="button"
                        onClick={() => setInstitutionFilter(inst)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                          institutionFilter === inst
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-indigo-400'
                        }`}
                      >
                        {inst} ({count})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-0.5">
                {filteredCatalogs.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 py-5 px-3 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    Nenhum curso encontrado para "{courseSearch}". Você pode cadastrar com IA ou
                    pedir pra gente incluir por e-mail abaixo!
                  </div>
                ) : (
                  filteredCatalogs.map((cat) => {
                    const isSelected = cat.id === selectedCatalog.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCatalogId(cat.id)}
                        className={`w-full text-left rounded-xl border p-3.5 flex items-center justify-between gap-3 transition-all cursor-pointer ${
                          isSelected
                            ? 'border-indigo-500 bg-indigo-500/8 ring-1 ring-indigo-500/30'
                            : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <BookOpen className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {cat.name}
                            </div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-400">
                              {cat.isStub
                                ? `${cat.institution} · ${cat.totalPeriods} períodos${cat.totalCredits ? ` · ${cat.totalCredits} créd.` : ''} · Carregado ao selecionar`
                                : `${cat.institution} · ${cat.totalPeriods} períodos · ${cat.courses.length} matérias · ${cat.classOffers.length} turmas`}
                            </div>
                          </div>
                        </div>
                        {isSelected && (
                          <span className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => openCatalogModal(true)}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-indigo-500 hover:bg-indigo-500/5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  Cadastrar curso com IA
                </button>
                <button
                  type="button"
                  onClick={() => openContactModal('course_request')}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-emerald-500/40 bg-emerald-500/8 hover:bg-emerald-500/15 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  Pedir inclusão por e-mail
                </button>
              </div>
            </div>

            {/* STEP B: CURRENT PERIOD */}
            <div className="space-y-3 pt-5 border-t border-zinc-200 dark:border-zinc-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center">
                    2
                  </span>
                  Em qual período você está agora?
                </label>

                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-zinc-500 dark:text-zinc-400">Semestre atual:</span>
                  <input
                    type="text"
                    value={currentSemesterLabel}
                    onChange={(e) => setCurrentSemesterLabel(e.target.value)}
                    placeholder="2026.2"
                    className="w-20 px-2 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono font-semibold text-center"
                  />
                </div>
              </div>

              <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                {periodsList.map((p) => {
                  const active = currentPeriod === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setCurrentPeriod(p)}
                      className={`py-2 rounded-xl border text-xs font-bold tabular-nums transition-all cursor-pointer ${
                        active
                          ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs scale-[1.03]'
                          : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-indigo-400'
                      }`}
                    >
                      {p}º
                    </button>
                  );
                })}
              </div>

              {/* Ideal Progress Pre-fill Option */}
              <label className="flex items-start gap-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoFillIdealProgress}
                  onChange={(e) => setAutoFillIdealProgress(e.target.checked)}
                  className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                />
                <div className="text-xs leading-relaxed">
                  <div className="font-semibold text-zinc-800 dark:text-zinc-200">
                    Deixar o fluxograma pré-preenchido para o {currentPeriod}º período ideal
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {currentPeriod === 1
                      ? 'Marca as matérias do 1º período como Cursando e o resto como Pendente.'
                      : `Marca automaticamente do 1º ao ${currentPeriod - 1}º período como Concluídas e o ${currentPeriod}º como Cursando — depois você só clica para corrigir o que for diferente!`}
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* Footer CTA */}
          <div className="px-5 sm:px-6 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/40 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={skipOnboarding}
              className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:underline cursor-pointer"
            >
              Já conheço o site, pular
            </button>

            <button
              type="submit"
              disabled={loadingCatalogId !== null}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 disabled:cursor-wait text-white shadow-sm transition-colors cursor-pointer"
            >
              {loadingCatalogId ? 'Carregando grade do curso…' : `Abrir meu Fluxograma (${currentPeriod}º per.)`}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
