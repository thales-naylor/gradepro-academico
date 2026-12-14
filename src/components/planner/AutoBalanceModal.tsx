import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CalendarCheck2,
  CheckCircle2,
  Info,
  Plus,
  RotateCcw,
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
  generateBalancedScenario,
  getAvailableGraduationTargets,
  getDefaultAutoBalanceConfig,
} from '../../utils/semesterBalancer';
import { formatDifficultyValue } from '../../utils/storage';

interface AutoBalanceModalProps {
  onClose: () => void;
}

export const AutoBalanceModal: React.FC<AutoBalanceModalProps> = ({ onClose }) => {
  const { state, updateSettings, createAutoBalancedScenario, pushToast } = useAppState();

  const [config, setConfig] = useState<AutoBalanceConfig>(() =>
    getDefaultAutoBalanceConfig(state.settings)
  );
  const [scenarioName, setScenarioName] = useState('Plano Auto-Balanceado');
  const [pairA, setPairA] = useState('');
  const [pairB, setPairB] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const pendingCourses = useMemo(
    () =>
      state.courses
        .filter((c) => c.status === 'pendente')
        .sort((a, b) => a.recommendedPeriod - b.recommendedPeriod || a.code.localeCompare(b.code)),
    [state.courses]
  );

  const coursesByCode = useMemo(
    () => new Map(state.courses.map((c) => [c.code, c])),
    [state.courses]
  );

  // Instant live preview of the generated plan with current criteria
  const livePreview = useMemo(() => {
    return generateBalancedScenario(state.courses, state.settings, {
      ...config,
      classOffers: state.classOffers,
      blockedSlots: state.settings.blockedSlots ?? [],
      scenarioName,
    });
  }, [state.courses, state.settings, state.classOffers, config, scenarioName]);

  const graduationOptions = useMemo(
    () =>
      getAvailableGraduationTargets(
        state.courses,
        state.settings,
        config.maxCreditsPerSemester
      ),
    [state.courses, state.settings, config.maxCreditsPerSemester]
  );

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
      targetGraduationTerm: null,
    });
  };

  const handleSaveOnly = () => {
    updateSettings({ autoBalanceConfig: config });
    pushToast({
      title: 'Critérios de balanceamento salvos',
      description: 'Essas regras também serão incluídas automaticamente no Dossiê p/ IA (.md).',
      tone: 'success',
    });
    onClose();
  };

  const handleGenerate = () => {
    createAutoBalancedScenario(config, scenarioName);
    onClose();
  };

  const lastTerm =
    livePreview.scenario.semesters[livePreview.scenario.semesters.length - 1]?.termCode ?? '—';

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4.5 h-4.5 text-indigo-500" />
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Critérios do Auto-Balanceamento de Semestres
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Personalize como o algoritmo (e o Dossiê p/ IA) distribui suas matérias pendentes.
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
          {/* Transparent Criteria Explanation Box */}
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              <Info className="w-3.5 h-3.5 shrink-0" />
              Como o algoritmo decide cada semestre (regras ativas agora):
            </div>
            <ul className="text-[11px] text-zinc-700 dark:text-zinc-300 space-y-1 pl-4 list-disc">
              <li>
                <strong>Pré-requisitos e Co-requisitos:</strong> sempre respeitados estritamente (co-requisitos entram juntos).
              </li>
              <li>
                <strong>Equilíbrio principal (Dificuldade ★ + Nº de matérias):</strong> meta de{' '}
                <strong>
                  ~{formatDifficultyValue(livePreview.effectiveTargetDifficulty)}★/semestre
                </strong>{' '}
                ({config.targetDifficultyPerSemester != null ? 'manual' : 'calculada automaticamente'}) e até{' '}
                <strong>{config.maxCoursesPerSemester} matérias simultâneas</strong>. Teto real de créditos em{' '}
                <strong>{config.maxCreditsPerSemester} cr</strong> (passar de {state.settings.maxCreditsWarning} cr gera apenas alerta suave, sem travar o balanceamento).
              </li>
              <li>
                <strong>Proteção contra sobrecarga:</strong>{' '}
                {config.maxHardCoursesPerSemester != null
                  ? `no máximo ${config.maxHardCoursesPerSemester} matéria(s) ≥ ${formatDifficultyValue(
                      config.hardCourseThreshold
                    )}★ no mesmo semestre`
                  : 'sem limite fixo de matérias difíceis'}
                {config.avoidPairs.length > 0 &&
                  ` + ${config.avoidPairs.length} par(es) proibido(s) junto`}.
              </li>
              <li>
                <strong>Ordem de prioridade:</strong>{' '}
                {config.prioritizeCriticalPath
                  ? 'Caminho Crítico primeiro (para não atrasar formatura)'
                  : 'sem peso extra para Caminho Crítico'}
                {config.lowPriorityNoUnlock
                  ? ' · Matérias que não prendem nada (Destrava 0) vão por último / preenchem folgas'
                  : ''}
                .
              </li>
              <li>
                <strong>Meta de formatura:</strong>{' '}
                {config.targetGraduationTerm
                  ? `forçar conclusão até ${config.targetGraduationTerm} (flexibilizando limite de difíceis/matérias se precisar, sem quebrar pré-requisitos ou o teto de ${config.maxCreditsPerSemester} cr).`
                  : 'automática (respeita todas as suas regras de conforto sem forçar prazo).'}
              </li>
              <li>
                <strong>Curva de carga ao longo do curso:</strong>{' '}
                {config.workloadCurve === 'strong_front_loaded'
                  ? 'bem mais pesado agora → bem leve no final (prioriza matérias difíceis nos próximos períodos para liberar tempo pro estágio/TCC).'
                  : config.workloadCurve === 'front_loaded'
                    ? 'mais pesado nos próximos períodos → mais leve nos períodos finais (ideal para estágio).'
                    : 'uniforme (mesma média de dificuldade ★ em todos os semestres).'}
              </li>
              <li>
                <strong>Horários:</strong>{' '}
                {config.respectSchedules
                  ? `verifica turmas ativas e garante 0 choques por semestre${
                      config.respectBlockedSlots && (state.settings.blockedSlots?.length ?? 0) > 0
                        ? ` + evita ${state.settings.blockedSlots?.length} bloqueio(s) de horário`
                        : ''
                    }${
                      config.dayCondensationBias !== 'none'
                        ? ` (com viés ${
                            config.dayCondensationBias === 'strong' ? 'forte' : 'moderado'
                          } para condensar em menos dias)`
                        : ''
                    }.`
                  : 'desligado (monta apenas pela grade curricular, ignorando choques de horário).'}
              </li>
            </ul>
          </div>

          {/* Section 1: Workload & Schedule Feasibility */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              1. Carga por Semestre & Viabilidade de Horários
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Meta de estrelas (★) — Principal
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
                  <option value="auto">Automático (média uniforme)</option>
                  <option value="10">Leve (~10★)</option>
                  <option value="12">Moderado-Leve (~12★)</option>
                  <option value="14">Equilibrado (~14★)</option>
                  <option value="16">Padrão (~16★)</option>
                  <option value="18">Intenso (~18★)</option>
                  <option value="20">Pesado (~20★)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Máx. matérias simultâneas
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={config.maxCoursesPerSemester}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      maxCoursesPerSemester: Math.max(1, Math.min(10, Number(e.target.value) || 6)),
                    }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Teto real de créditos (UFRJ: 32)
                </label>
                <input
                  type="number"
                  min={8}
                  max={60}
                  value={config.maxCreditsPerSemester}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      maxCreditsPerSemester: Math.max(8, Number(e.target.value) || 32),
                    }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={config.respectSchedules}
                onChange={(e) => setConfig((p) => ({ ...p, respectSchedules: e.target.checked }))}
                className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
              />
              <span>
                <strong>Garantir viabilidade de horários:</strong> evitar choques entre turmas ativas e já preencher as turmas no calendário
              </span>
            </label>

            {config.respectSchedules && (
              <div className="space-y-2.5 pt-1">
                <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.respectBlockedSlots}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, respectBlockedSlots: e.target.checked }))
                    }
                    className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                  />
                  <span>
                    <strong>Respeitar horários proibidos:</strong> evita turmas que colidam com seus{' '}
                    <strong>{state.settings.blockedSlots?.length ?? 0}</strong> bloqueio(s) globais/multi-período
                  </span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-zinc-700 dark:text-zinc-300">
                    Viés de condensação de dias (agrupar aulas em menos dias):
                  </span>
                  <div className="flex rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden text-xs">
                    {(
                      [
                        { id: 'none', label: 'Desligado' },
                        { id: 'moderate', label: 'Moderado' },
                        { id: 'strong', label: 'Forte' },
                      ] as { id: DayCondensationBias; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setConfig((p) => ({ ...p, dayCondensationBias: opt.id }))}
                        className={`px-3 py-1 font-medium cursor-pointer transition-colors ${
                          config.dayCondensationBias === opt.id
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
            )}
          </div>

          {/* Section 2: Hard Courses & Avoid-Together Pairs */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              2. Evitar Matérias Muito Difíceis Juntas
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Considerar "muito difícil" a partir de:
                </label>
                <select
                  value={String(config.hardCourseThreshold)}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, hardCourseThreshold: Number(e.target.value) }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                >
                  <option value="3.5">3.5★ ou mais</option>
                  <option value="4">4.0★ ou mais (Padrão)</option>
                  <option value="4.5">4.5★ ou mais</option>
                  <option value="5">Apenas 5.0★</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Máximo de matérias muito difíceis juntas:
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
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                >
                  <option value="1">No máximo 1 por semestre (bem tranquilo)</option>
                  <option value="2">No máximo 2 por semestre (recomendado)</option>
                  <option value="3">No máximo 3 por semestre</option>
                  <option value="none">Sem limite</option>
                </select>
              </div>
            </div>

            {/* Explicit Avoid Pairs */}
            <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
              <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                <Ban className="w-3.5 h-3.5 text-rose-500" />
                Pares específicos que você NÃO quer cursar juntos:
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <select
                  value={pairA}
                  onChange={(e) => setPairA(e.target.value)}
                  className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                >
                  <option value="">Matéria A...</option>
                  {pendingCourses.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name} ({formatDifficultyValue(c.difficulty)}★)
                    </option>
                  ))}
                </select>

                <span className="text-xs text-zinc-400 font-semibold">×</span>

                <select
                  value={pairB}
                  onChange={(e) => setPairB(e.target.value)}
                  className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                >
                  <option value="">Matéria B...</option>
                  {pendingCourses
                    .filter((c) => c.code !== pairA)
                    .map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.name} ({formatDifficultyValue(c.difficulty)}★)
                      </option>
                    ))}
                </select>

                <button
                  type="button"
                  disabled={!pairA || !pairB || pairA === pairB}
                  onClick={handleAddPair}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Evitar
                </button>
              </div>

              {config.avoidPairs.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {config.avoidPairs.map(([a, b], idx) => (
                    <span
                      key={`${a}-${b}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-medium"
                    >
                      <span className="font-mono font-bold">{a}</span>
                      <span className="opacity-70">não juntar com</span>
                      <span className="font-mono font-bold">{b}</span>
                      <span className="hidden md:inline text-[10px] opacity-70">
                        ({coursesByCode.get(a)?.name.slice(0, 14)} /{' '}
                        {coursesByCode.get(b)?.name.slice(0, 14)})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemovePair(idx)}
                        className="hover:text-rose-500 cursor-pointer"
                        title="Remover regra"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Prioritization Rules */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              3. Critérios de Prioridade
            </h3>

            <label className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={config.prioritizeCriticalPath}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, prioritizeCriticalPath: e.target.checked }))
                }
                className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
              />
              <span>
                <strong>Priorizar Caminho Crítico:</strong> encaixa primeiro as disciplinas com maiores cadeias de pré-requisitos para evitar atrasar a formatura.
              </span>
            </label>

            <label className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={config.lowPriorityNoUnlock}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, lowPriorityNoUnlock: e.target.checked }))
                }
                className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
              />
              <span>
                <strong>Baixa prioridade para matérias que não prendem nada (Destrava 0):</strong> optativas e matérias sem dependentes ficam por último ou servem para completar carga leve sem tomar vaga de matérias-chave.
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-zinc-700 dark:text-zinc-300">
                Meta de formatura (dentro do mínimo possível):
              </span>
              <select
                value={config.targetGraduationTerm ?? 'auto'}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    targetGraduationTerm: e.target.value === 'auto' ? null : e.target.value,
                  }))
                }
                className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
              >
                <option value="auto">Automática (sem forçar prazo)</option>
                {graduationOptions.map((opt) => (
                  <option key={opt.termCode} value={opt.termCode}>
                    {opt.termCode} ({opt.semestersCount} sem
                    {opt.isMinimum ? ' · Mínimo possível' : ''})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-zinc-700 dark:text-zinc-300">
                Curva de carga (deixar o final mais leve p/ estágio):
              </span>
              <div className="flex rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden text-xs">
                {(
                  [
                    { id: 'balanced', label: 'Uniforme' },
                    { id: 'front_loaded', label: 'Leve no final' },
                    { id: 'strong_front_loaded', label: 'Estágio ++' },
                  ] as { id: WorkloadCurve; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setConfig((p) => ({ ...p, workloadCurve: opt.id }))}
                    className={`px-3 py-1 font-medium cursor-pointer transition-colors ${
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-zinc-700 dark:text-zinc-300">
                Peso de seguir a ordem recomendada dos períodos:
              </span>
              <div className="flex rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden text-xs">
                {(
                  [
                    { id: 'low', label: 'Baixo' },
                    { id: 'medium', label: 'Médio' },
                    { id: 'high', label: 'Alto' },
                  ] as { id: RecommendedOrderWeight; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setConfig((p) => ({ ...p, respectRecommendedOrder: opt.id }))
                    }
                    className={`px-3 py-1 font-medium cursor-pointer transition-colors ${
                      config.respectRecommendedOrder === opt.id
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

          {/* Section 4: Live Preview + Scenario Name */}
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                Prévia em tempo real com estes critérios:
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-100 tabular-nums">
                <CalendarCheck2 className="w-3.5 h-3.5 text-indigo-500" />
                {livePreview.scenario.semesters.length} semestres · Formatura em {lastTerm}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px] tabular-nums">
              {livePreview.scenario.semesters.map((sem, idx) => (
                <span
                  key={sem.id}
                  className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200"
                >
                  <strong>{sem.termCode}</strong>: {sem.selectedCourses.length} mat ·{' '}
                  {formatDifficultyValue(livePreview.semesterDifficultyTotals[idx] ?? 0)}★
                </span>
              ))}
            </div>

            {livePreview.relaxedRules.length > 0 && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                <strong>Regras flexibilizadas para formar em {config.targetGraduationTerm}:</strong>{' '}
                {livePreview.relaxedRules.join(' → ')}.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Nome do cenário:
              </label>
              <input
                type="text"
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
                className="flex-1 min-w-[180px] px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restaurar padrões
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveOnly}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 cursor-pointer"
            >
              Apenas Salvar Critérios
            </button>
            <button
              type="button"
              onClick={handleGenerate}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Gerar Cenário Balanceado
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
