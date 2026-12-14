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
  type AutoBalanceScopeMode,
  generateBalancedScenario,
  getAvailableGraduationTargets,
  getDefaultAutoBalanceConfig,
} from '../../utils/semesterBalancer';
import { formatDifficultyValue } from '../../utils/storage';

interface AutoBalanceModalProps {
  onClose: () => void;
}

export const AutoBalanceModal: React.FC<AutoBalanceModalProps> = ({ onClose }) => {
  const {
    state,
    activeScenario,
    applyAutoBalance,
    updateSettings,
    pushToast,
  } = useAppState();

  const [config, setConfig] = useState<AutoBalanceConfig>(() =>
    getDefaultAutoBalanceConfig(state.settings)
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
        state.settings,
        config.maxCreditsPerSemester
      ),
    [state.courses, state.settings, config.maxCreditsPerSemester]
  );

  const livePreview = useMemo(() => {
    return generateBalancedScenario(state.courses, state.settings, {
      ...config,
      baseScenario: scopeMode === 'scratch' ? undefined : activeScenario,
      scopeMode,
      startFromSemesterIndex: startFromIdx,
      selectedSemesterIds,
      classOffers: state.classOffers,
      blockedSlots: state.settings.blockedSlots ?? [],
    });
  }, [
    state.courses,
    state.settings,
    state.classOffers,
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

  const canApply =
    scopeMode !== 'selected_semesters' || selectedSemesterIds.length > 0;

  const handleRun = (mode: 'update_current' | 'new_scenario') => {
    if (!canApply) return;
    applyAutoBalance(
      {
        ...config,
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
    updateSettings({ autoBalanceConfig: config });
    pushToast({
      title: 'Preferências salvas',
      description: 'Também incluídas no Dossiê p/ IA (.md).',
      tone: 'success',
    });
    onClose();
  };

  const lastNonEmptySem = [...livePreview.scenario.semesters]
    .reverse()
    .find((s) => s.selectedCourses.length > 0);
  const lastTerm = lastNonEmptySem?.termCode ?? '—';

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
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
                Escolha o que manter fixo e deixe o algoritmo distribuir o resto sem choques.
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
          {/* 1. SCOPE (SIMPLE & CLEAR) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                1. O que você quer balancear?
              </span>
              {(lockedCount > 0 || pinnedCount > 0) && (
                <span className="inline-flex items-center gap-2 text-[11px] text-indigo-600 dark:text-indigo-400">
                  {lockedCount > 0 && (
                    <span className="inline-flex items-center gap-0.5">
                      <Lock className="w-3 h-3" /> {lockedCount} período(s) fixo(s)
                    </span>
                  )}
                  {pinnedCount > 0 && (
                    <span className="inline-flex items-center gap-0.5">
                      <Pin className="w-3 h-3" /> {pinnedCount} matéria(s) fixada(s)
                    </span>
                  )}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  {
                    id: 'respect_pinned',
                    title: 'Respeitar meus fixos',
                    desc: 'Mantém períodos 🔒 e matérias 📌 no lugar e preenche o resto.',
                  },
                  {
                    id: 'from_semester',
                    title: 'Só daqui pra frente',
                    desc: 'Congela os períodos iniciais já montados e balanceia o futuro.',
                  },
                  {
                    id: 'selected_semesters',
                    title: 'Só períodos selecionados',
                    desc: 'Preenche apenas 1 ou 2 semestres escolhidos sem mexer nos outros.',
                  },
                  {
                    id: 'scratch',
                    title: 'Recomeçar do zero',
                    desc: 'Ignora fixações e redistribui todas as matérias pendentes.',
                  },
                ] as { id: AutoBalanceScopeMode; title: string; desc: string }[]
              ).map((opt) => {
                const active = scopeMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setScopeMode(opt.id)}
                    className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/30'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/30 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {opt.title}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Extra selector for from_semester */}
            {scopeMode === 'from_semester' && (
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-zinc-700 dark:text-zinc-200 font-medium">
                  Começar a balancear a partir de:
                </span>
                <select
                  value={startFromIdx}
                  onChange={(e) => setStartFromIdx(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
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

            {/* Extra selector for selected_semesters */}
            {scopeMode === 'selected_semesters' && (
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3 space-y-2">
                <div className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                  Selecione quais períodos deseja preencher:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeScenario.semesters.map((sem) => {
                    const checked = selectedSemesterIds.includes(sem.id);
                    return (
                      <button
                        key={sem.id}
                        type="button"
                        disabled={Boolean(sem.locked)}
                        onClick={() => toggleSelectedSemester(sem.id)}
                        title={sem.locked ? 'Período travado com 🔒' : undefined}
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
              </div>
            )}
          </div>

          {/* 2. ESSENTIALS (SIMPLE MODE) */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-3">
            <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 block">
              2. Ritmo e preferências essenciais
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Carga por semestre (Dificuldade ★)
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

            <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.respectSchedules}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, respectSchedules: e.target.checked }))
                  }
                  className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                />
                0 choques de horário
              </label>

              {config.respectSchedules && (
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
              )}
            </div>
          </div>

          {/* 3. ADVANCED ACCORDION (CLOSED BY DEFAULT) */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full px-3.5 py-2.5 bg-zinc-50/70 dark:bg-zinc-950/40 flex items-center justify-between text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
                Ajustes avançados (limites, meta de formatura, pares proibidos, condensação)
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
                      Teto créditos (UFRJ: 32)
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
                      className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Meta de formatura
                    </label>
                    <select
                      value={config.targetGraduationTerm ?? 'auto'}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          targetGraduationTerm:
                            e.target.value === 'auto' ? null : e.target.value,
                        }))
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    >
                      <option value="auto">Automática</option>
                      {graduationOptions.map((opt) => (
                        <option key={opt.termCode} value={opt.termCode}>
                          {opt.termCode} ({opt.semestersCount} sem{opt.isMinimum ? ' · Mín' : ''})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                      Máx. difíceis juntas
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

          {/* 4. LIVE PREVIEW SUMMARY */}
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CalendarCheck2 className="w-4 h-4" />
                Prévia do resultado: {livePreview.scenario.semesters.length} semestres · Último:{' '}
                {lastTerm}
              </span>
              <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                {livePreview.scheduledCount} alocadas · {livePreview.assignedOffersCount} turmas sem choque
              </span>
            </div>

            {livePreview.relaxedRules.length > 0 && (
              <div className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Para atingir a meta de formatura ({config.targetGraduationTerm}), flexibilizou:{' '}
                  <strong>{livePreview.relaxedRules.join('; ')}</strong>.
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
