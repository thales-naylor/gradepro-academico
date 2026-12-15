import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CopyPlus,
  Lock,
  Pin,
  Plus,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type {
  AutoBalanceConfig,
  DayCondensationBias,
  RecommendedOrderWeight,
  WorkloadCurve,
} from '../../types';
import {
  getCatalogElectives,
  getGenericElectiveSlots,
} from '../../utils/electives';
import {
  type AutoBalanceScopeMode,
  generateBalancedScenario,
  getAvailableGraduationTargets,
  getDefaultAutoBalanceConfig,
  getJubilamentoInfo,
} from '../../utils/semesterBalancer';
import { formatDifficultyValue } from '../../utils/storage';

interface AutoBalanceModalProps {
  onClose: () => void;
}

export const AutoBalanceModal: React.FC<AutoBalanceModalProps> = ({ onClose }) => {
  const {
    state,
    activeCatalog,
    activeScenario,
    applyAutoBalance,
    updateSettings,
    pushToast,
  } = useAppState();

  const defaultJubilamento = Math.max(2, activeCatalog.totalPeriods * 2);

  const [config, setConfig] = useState<AutoBalanceConfig>(() => {
    const base = getDefaultAutoBalanceConfig(state.settings);
    const hasExplicitSavedTarget =
      state.settings.autoBalanceConfig?.targetGraduationTerm !== undefined;
    return {
      ...base,
      targetGraduationTerm: hasExplicitSavedTarget ? base.targetGraduationTerm : 'minimum',
    };
  });
  const [maxCoursePeriods, setMaxCoursePeriods] = useState<number>(
    () => state.settings.maxCoursePeriods ?? defaultJubilamento
  );
  const [requiredElectivesCount, setRequiredElectivesCount] = useState<number>(
    () => state.settings.requiredElectivesCount ?? 0
  );
  const [scopeMode, setScopeMode] = useState<AutoBalanceScopeMode>('respect_pinned');
  const [startFromIdx, setStartFromIdx] = useState<number>(() =>
    activeScenario.semesters.length > 1 ? 1 : 0
  );
  const [selectedSemesterIds, setSelectedSemesterIds] = useState<string[]>(() =>
    activeScenario.semesters[0] ? [activeScenario.semesters[0].id] : []
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [pairA, setPairA] = useState('');
  const [pairB, setPairB] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const catalogElectives = useMemo(
    () => getCatalogElectives(state.courses),
    [state.courses]
  );
  const genericElectiveSlots = useMemo(
    () => getGenericElectiveSlots(state.courses),
    [state.courses]
  );
  const chosenElectivesCount = useMemo(
    () => catalogElectives.filter((c) => c.inStudentPlan || c.status !== 'pendente').length,
    [catalogElectives]
  );

  const effectiveSettings = useMemo(
    () => ({
      ...state.settings,
      maxCoursePeriods,
      requiredElectivesCount,
    }),
    [state.settings, maxCoursePeriods, requiredElectivesCount]
  );

  const jubInfo = useMemo(
    () => getJubilamentoInfo(effectiveSettings, activeCatalog.totalPeriods),
    [effectiveSettings, activeCatalog.totalPeriods]
  );

  const lockedCount = useMemo(
    () => activeScenario.semesters.filter((s) => s.locked).length,
    [activeScenario.semesters]
  );

  const pinnedCount = useMemo(
    () =>
      activeScenario.semesters.reduce(
        (sum, s) => sum + s.selectedCourses.filter((c) => c.pinned).length,
        0
      ),
    [activeScenario.semesters]
  );

  const pendingCourses = useMemo(
    () =>
      state.courses
        .filter((c) => c.status === 'pendente')
        .sort((a, b) => a.recommendedPeriod - b.recommendedPeriod || a.code.localeCompare(b.code)),
    [state.courses]
  );

  const graduationOptions = useMemo(
    () =>
      getAvailableGraduationTargets(
        state.courses,
        effectiveSettings,
        config.maxCreditsPerSemester,
        10,
        activeCatalog.totalPeriods
      ),
    [state.courses, effectiveSettings, config.maxCreditsPerSemester, activeCatalog.totalPeriods]
  );

  const livePreview = useMemo(() => {
    return generateBalancedScenario(state.courses, effectiveSettings, {
      ...config,
      catalogTotalPeriods: activeCatalog.totalPeriods,
      baseScenario: scopeMode === 'scratch' ? undefined : activeScenario,
      scopeMode,
      startFromSemesterIndex: startFromIdx,
      selectedSemesterIds,
      classOffers: state.classOffers,
      blockedSlots: state.settings.blockedSlots ?? [],
    });
  }, [
    state.courses,
    effectiveSettings,
    state.classOffers,
    state.settings.blockedSlots,
    activeCatalog.totalPeriods,
    activeScenario,
    config,
    scopeMode,
    startFromIdx,
    selectedSemesterIds,
  ]);

  const toggleSelectedSemester = (id: string) => {
    setSelectedSemesterIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAddPair = () => {
    if (!pairA || !pairB || pairA === pairB) return;
    const normalized: [string, string] = pairA < pairB ? [pairA, pairB] : [pairB, pairA];
    const exists = config.avoidPairs.some(
      ([a, b]) =>
        (a === normalized[0] && b === normalized[1]) ||
        (a === normalized[1] && b === normalized[0])
    );
    if (exists) return;
    setConfig((prev) => ({
      ...prev,
      avoidPairs: [...prev.avoidPairs, normalized],
    }));
    setPairA('');
    setPairB('');
  };

  const handleRemovePair = (idx: number) => {
    setConfig((prev) => ({
      ...prev,
      avoidPairs: prev.avoidPairs.filter((_, i) => i !== idx),
    }));
  };

  const handleResetDefaults = () => {
    setMaxCoursePeriods(defaultJubilamento);
    setConfig({
      maxCreditsPerSemester: state.settings.maxCreditsLimit ?? 32,
      maxCoursesPerSemester: 6,
      targetDifficultyPerSemester: null,
      hardCourseThreshold: 4,
      maxHardCoursesPerSemester: 2,
      avoidPairs: [],
      prioritizeCriticalPath: true,
      lowPriorityNoUnlock: true,
      respectRecommendedOrder: 'medium',
      respectSchedules: true,
      respectBlockedSlots: true,
      dayCondensationBias: 'moderate',
      workloadCurve: 'balanced',
      targetGraduationTerm: 'minimum',
    });
  };

  const canApply =
    scopeMode !== 'selected_semesters' || selectedSemesterIds.length > 0;

  const handleRun = (mode: 'update_current' | 'new_scenario') => {
    if (!canApply) return;
    if (
      maxCoursePeriods !== state.settings.maxCoursePeriods ||
      requiredElectivesCount !== (state.settings.requiredElectivesCount ?? 0)
    ) {
      updateSettings({ maxCoursePeriods, requiredElectivesCount });
    }
    applyAutoBalance(
      {
        ...config,
        catalogTotalPeriods: activeCatalog.totalPeriods,
        baseScenario: scopeMode === 'scratch' ? undefined : activeScenario,
        scopeMode,
        startFromSemesterIndex: startFromIdx,
        selectedSemesterIds,
      },
      mode
    );
    onClose();
  };

  const handleSavePrefsOnly = () => {
    updateSettings({ autoBalanceConfig: config, maxCoursePeriods });
    pushToast({
      title: 'Preferências salvas',
      description: 'Critérios e teto de jubilamento atualizados.',
      tone: 'success',
    });
    onClose();
  };

  const minGradOption = graduationOptions[0] ?? null;
  const nonMinGradOptions = graduationOptions.filter((opt) => !opt.isMinimum);
  const resolvedSelectValue =
    config.targetGraduationTerm === null
      ? 'auto'
      : config.targetGraduationTerm === 'minimum' ||
          (minGradOption && config.targetGraduationTerm === minGradOption.termCode)
        ? 'minimum'
        : config.targetGraduationTerm;

  const lastNonEmptySem = [...livePreview.scenario.semesters]
    .reverse()
    .find((s) => s.selectedCourses.length > 0);
  const lastTerm = lastNonEmptySem?.termCode ?? '—';
  const finishedEarlierThanCap =
    Boolean(config.targetGraduationTerm) &&
    config.targetGraduationTerm !== 'minimum' &&
    lastTerm !== '—' &&
    lastTerm < config.targetGraduationTerm! &&
    livePreview.relaxedRules.length === 0;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full max-w-2xl h-[100dvh] sm:h-auto sm:max-h-[90vh] flex flex-col rounded-none sm:rounded-2xl border-0 sm:border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Auto-Balancear Semestres
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Defina seu prazo máximo de conclusão, o que manter fixo e o ritmo desejado.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* 1. PRIMARY: MAX GRADUATION DEADLINE + JUBILAMENTO CEILING */}
          <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/5 p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
              <div className="sm:col-span-7">
                <label className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100 mb-1">
                  Prazo máximo de conclusão desejado
                </label>
                <select
                  value={resolvedSelectValue}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      targetGraduationTerm:
                        e.target.value === 'auto' ? null : e.target.value,
                    }))
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium"
                >
                  <option value="minimum">
                    {minGradOption
                      ? `Mínimo possível — Até ${minGradOption.termCode} (${minGradOption.semestersCount} sem)`
                      : 'Mínimo possível'}
                  </option>
                  {nonMinGradOptions.map((opt) => (
                    <option key={opt.termCode} value={opt.termCode}>
                      Até {opt.termCode} ({opt.semestersCount} sem
                      {opt.isJubilamento ? ' · Jubilamento' : ''})
                    </option>
                  ))}
                  <option value="auto">
                    Sem prazo extra (limite: jubilamento em {jubInfo.deadlineTermCode})
                  </option>
                </select>
                <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                  É um <strong>teto máximo</strong>: se der para formar antes respeitando suas regras,
                  forma antes; se precisar, flexibiliza dificuldade — <strong>nunca</strong> cria
                  choques entre turmas.
                </p>
              </div>

              <div className="sm:col-span-5">
                <label className="flex items-center justify-between text-xs font-semibold text-zinc-900 dark:text-zinc-100 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
                    Teto de jubilamento
                  </span>
                  {maxCoursePeriods !== defaultJubilamento && (
                    <button
                      type="button"
                      onClick={() => setMaxCoursePeriods(defaultJubilamento)}
                      className="text-[10px] font-normal text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      padrão 2× ({defaultJubilamento})
                    </button>
                  )}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={Math.max(activeCatalog.totalPeriods, state.settings.currentPeriod + 1)}
                    max={40}
                    value={maxCoursePeriods}
                    onChange={(e) =>
                      setMaxCoursePeriods(
                        Math.max(
                          state.settings.currentPeriod + 1,
                          Number(e.target.value) || defaultJubilamento
                        )
                      )
                    }
                    className="w-20 px-2.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono font-semibold"
                  />
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-tight">
                    <div>
                      períodos → <strong>{jubInfo.deadlineTermCode}</strong>
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      2× duração ({activeCatalog.totalPeriods} per.) · restam{' '}
                      {jubInfo.remainingSemesters}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 2. COMPACT SCOPE BAR */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Escopo do balanceamento
              </span>
              {(lockedCount > 0 || pinnedCount > 0) && (
                <span className="inline-flex items-center gap-2 text-[11px] text-indigo-600 dark:text-indigo-400">
                  {lockedCount > 0 && (
                    <span className="inline-flex items-center gap-0.5">
                      <Lock className="w-3 h-3" /> {lockedCount} fixo(s)
                    </span>
                  )}
                  {pinnedCount > 0 && (
                    <span className="inline-flex items-center gap-0.5">
                      <Pin className="w-3 h-3" /> {pinnedCount} fixada(s)
                    </span>
                  )}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden text-xs">
              {(
                [
                  { id: 'respect_pinned', label: 'Respeitar fixos' },
                  { id: 'from_semester', label: 'Daqui pra frente' },
                  { id: 'selected_semesters', label: 'Só selecionados' },
                  { id: 'scratch', label: 'Do zero' },
                ] as { id: AutoBalanceScopeMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScopeMode(opt.id)}
                  className={`py-2 px-2 font-medium cursor-pointer transition-colors border-r last:border-r-0 border-zinc-200 dark:border-zinc-700 ${
                    scopeMode === opt.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {scopeMode === 'from_semester' && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-zinc-600 dark:text-zinc-300">
                  Começar a balancear a partir de:
                </span>
                <select
                  value={startFromIdx}
                  onChange={(e) => setStartFromIdx(Number(e.target.value))}
                  className="px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
                >
                  {activeScenario.semesters.map((sem, idx) => (
                    <option key={sem.id} value={idx}>
                      {sem.label} ({idx === 0 ? 'todos' : `mantém ${idx} anterior(es)`})
                    </option>
                  ))}
                  <option value={activeScenario.semesters.length}>
                    Próximo semestre novo (mantém todos os {activeScenario.semesters.length} atuais)
                  </option>
                </select>
              </div>
            )}

            {scopeMode === 'selected_semesters' && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 p-2.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-zinc-500 mr-1">Preencher só:</span>
                {activeScenario.semesters.map((sem) => {
                  const checked = selectedSemesterIds.includes(sem.id);
                  return (
                    <button
                      key={sem.id}
                      type="button"
                      disabled={Boolean(sem.locked)}
                      onClick={() => toggleSelectedSemester(sem.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        checked
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {sem.locked ? '🔒 ' : ''}
                      {sem.termCode} ({sem.periodNumber}º)
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. WORKLOAD & SCHEDULE ESSENTIALS */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Ritmo de dificuldade (★ / semestre)
                </label>
                <select
                  value={
                    config.targetDifficultyPerSemester === null
                      ? 'auto'
                      : String(config.targetDifficultyPerSemester)
                  }
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      targetDifficultyPerSemester:
                        e.target.value === 'auto' ? null : Number(e.target.value),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                >
                  <option value="auto">
                    Automático (~{formatDifficultyValue(livePreview.effectiveTargetDifficulty)}★)
                  </option>
                  <option value="10">Leve (~10★)</option>
                  <option value="12">Moderado-Leve (~12★)</option>
                  <option value="14">Equilibrado (~14★)</option>
                  <option value="16">Padrão (~16★)</option>
                  <option value="18">Intenso (~18★)</option>
                  <option value="20">Pesado (~20★)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Curva de carga (Estágio no final)
                </label>
                <div className="grid grid-cols-3 rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden text-[11px]">
                  {(
                    [
                      { id: 'balanced', label: 'Uniforme' },
                      { id: 'front_loaded', label: 'Leve fim' },
                      { id: 'strong_front_loaded', label: 'Estágio ++' },
                    ] as { id: WorkloadCurve; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setConfig((p) => ({ ...p, workloadCurve: opt.id }))}
                      className={`py-1.5 font-medium cursor-pointer transition-colors ${
                        config.workloadCurve === opt.id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span
                title="Regra obrigatória: o Auto-Balanceador nunca coloca duas turmas com choque de horário no mesmo semestre."
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/35 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                0 choques de horário (sempre ativo)
              </span>

              <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.respectBlockedSlots}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, respectBlockedSlots: e.target.checked }))
                  }
                  className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                />
                Respeitar horários proibidos ({state.settings.blockedSlots?.length ?? 0})
              </label>
            </div>

            {catalogElectives.length > 0 && genericElectiveSlots.length === 0 && (
              <div className="pt-2.5 border-t border-zinc-200/70 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-medium text-zinc-800 dark:text-zinc-200">
                    Total de eletivas no plano
                  </span>
                  <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                    {chosenElectivesCount} escolhida(s) por você · se faltar, o algoritmo escolhe
                    entre as {catalogElectives.length} optativas do catálogo.
                  </span>
                </div>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={requiredElectivesCount}
                  onChange={(e) =>
                    setRequiredElectivesCount(Math.max(0, Math.min(30, Number(e.target.value) || 0)))
                  }
                  className="w-16 px-2 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono font-bold text-center"
                />
              </div>
            )}
          </div>

          {/* 4. ADVANCED ACCORDION (CLOSED BY DEFAULT) */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full px-3.5 py-2.5 bg-zinc-50/70 dark:bg-zinc-950/40 flex items-center justify-between text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
                Ajustes avançados (limites de difíceis juntas, créditos, pares proibidos, condensação)
              </span>
              {showAdvanced ? (
                <ChevronUp className="w-4 h-4 text-zinc-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-400" />
              )}
            </button>

            {showAdvanced && (
              <div className="p-3.5 space-y-3.5 border-t border-zinc-200 dark:border-zinc-800">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Máx. matérias / sem.
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={config.maxCoursesPerSemester}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          maxCoursesPerSemester: Math.max(
                            1,
                            Math.min(10, Number(e.target.value) || 6)
                          ),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Teto créditos / sem.
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={config.maxCreditsPerSemester}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        setConfig((p) => ({
                          ...p,
                          maxCreditsPerSemester: Number.isFinite(raw) ? Math.max(0, Math.min(60, raw)) : 0,
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Condensação de dias
                    </label>
                    <select
                      value={config.dayCondensationBias}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          dayCondensationBias: e.target.value as DayCondensationBias,
                        }))
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    >
                      <option value="none">Desligada</option>
                      <option value="moderate">Moderada</option>
                      <option value="strong">Forte (menos dias)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Difícil a partir de
                    </label>
                    <select
                      value={String(config.hardCourseThreshold)}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          hardCourseThreshold: Number(e.target.value),
                        }))
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    >
                      <option value="3.5">3.5★+</option>
                      <option value="4">4.0★+</option>
                      <option value="4.5">4.5★+</option>
                      <option value="5">5.0★</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Máx. difíceis simultâneas
                    </label>
                    <select
                      value={
                        config.maxHardCoursesPerSemester === null
                          ? 'none'
                          : String(config.maxHardCoursesPerSemester)
                      }
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          maxHardCoursesPerSemester:
                            e.target.value === 'none' ? null : Number(e.target.value),
                        }))
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    >
                      <option value="1">Até 1</option>
                      <option value="2">Até 2</option>
                      <option value="3">Até 3</option>
                      <option value="none">Sem limite</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-zinc-700 dark:text-zinc-300">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.prioritizeCriticalPath}
                      onChange={(e) =>
                        setConfig((p) => ({ ...p, prioritizeCriticalPath: e.target.checked }))
                      }
                      className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                    />
                    Priorizar Caminho Crítico
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.lowPriorityNoUnlock}
                      onChange={(e) =>
                        setConfig((p) => ({ ...p, lowPriorityNoUnlock: e.target.checked }))
                      }
                      className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                    />
                    Baixa prioridade p/ Destrava 0
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <span>Ordem recomendada:</span>
                    <select
                      value={config.respectRecommendedOrder}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          respectRecommendedOrder: e.target.value as RecommendedOrderWeight,
                        }))
                      }
                      className="px-1.5 py-0.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    >
                      <option value="low">Fraca</option>
                      <option value="medium">Média</option>
                      <option value="high">Forte</option>
                    </select>
                  </label>
                </div>

                {/* Avoid pairs */}
                <div className="pt-2 border-t border-zinc-200/70 dark:border-zinc-800 space-y-2">
                  <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 flex items-center gap-1">
                    <Ban className="w-3 h-3 text-rose-500" />
                    Pares que não quer cursar juntos:
                  </div>
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                    <select
                      value={pairA}
                      onChange={(e) => setPairA(e.target.value)}
                      className="flex-1 min-w-[120px] px-2 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    >
                      <option value="">Matéria A...</option>
                      {pendingCourses.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} — {c.name}
                        </option>
                      ))}
                    </select>
                    <span className="text-xs text-zinc-400">×</span>
                    <select
                      value={pairB}
                      onChange={(e) => setPairB(e.target.value)}
                      className="flex-1 min-w-[120px] px-2 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    >
                      <option value="">Matéria B...</option>
                      {pendingCourses
                        .filter((c) => c.code !== pairA)
                        .map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code} — {c.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={!pairA || !pairB}
                      onClick={handleAddPair}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Evitar
                    </button>
                  </div>
                  {config.avoidPairs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {config.avoidPairs.map(([a, b], idx) => (
                        <span
                          key={`${a}-${b}-${idx}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] font-mono"
                        >
                          {a} × {b}
                          <button
                            type="button"
                            onClick={() => handleRemovePair(idx)}
                            className="hover:text-rose-500 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleResetDefaults}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Restaurar padrões
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePrefsOnly}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Salvar só critérios
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 5. LIVE PREVIEW SUMMARY */}
          <div
            className={`rounded-xl border p-3 space-y-2 ${
              livePreview.exceedsJubilamento
                ? 'border-rose-500/45 bg-rose-500/8'
                : 'border-emerald-500/30 bg-emerald-500/5'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  livePreview.exceedsJubilamento
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <CalendarCheck2 className="w-4 h-4" />
                Prévia: {livePreview.scenario.semesters.length} semestres · Formatura em{' '}
                {lastTerm}
              </span>
              <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                {livePreview.scheduledCount} alocadas · {livePreview.assignedOffersCount} turmas sem choque
              </span>
            </div>

            {finishedEarlierThanCap && (
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                ✓ Conclui antes do seu teto ({config.targetGraduationTerm}) respeitando todas as regras!
              </div>
            )}

            {livePreview.exceedsJubilamento && (
              <div className="flex items-start gap-1.5 text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Atenção: ultrapassa o teto de jubilamento ({maxCoursePeriods} períodos →{' '}
                  {jubInfo.deadlineTermCode}).
                </span>
              </div>
            )}

            {livePreview.relaxedRules.length > 0 && (
              <div className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Para cumprir o prazo máximo ({config.targetGraduationTerm ?? jubInfo.deadlineTermCode}),
                  flexibilizou: <strong>{livePreview.relaxedRules.join('; ')}</strong>.
                </span>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {livePreview.scenario.semesters.map((sem, idx) => (
                <span
                  key={sem.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white/80 dark:bg-zinc-900/80 text-[11px] font-mono"
                >
                  {sem.locked && <Lock className="w-2.5 h-2.5 text-indigo-500" />}
                  <strong>{sem.termCode}</strong>: {sem.selectedCourses.length}m ·{' '}
                  {formatDifficultyValue(livePreview.semesterDifficultyTotals[idx] ?? 0)}★
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/40">
          <button
            type="button"
            disabled={!canApply}
            onClick={() => handleRun('new_scenario')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 disabled:opacity-40 cursor-pointer"
          >
            <CopyPlus className="w-3.5 h-3.5" />
            Salvar como novo cenário
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canApply}
              onClick={() => handleRun('update_current')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white shadow-xs cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Atualizar este cenário
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
