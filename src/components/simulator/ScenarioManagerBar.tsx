import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  Copy,
  Edit3,
  Plus,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { GraduationForecast } from '../../utils/dependencyGraph';
import { AutoBalanceModal } from '../planner/AutoBalanceModal';

interface ScenarioManagerBarProps {
  forecast: GraduationForecast;
  totalIssues: number;
}

export const ScenarioManagerBar: React.FC<ScenarioManagerBarProps> = ({
  forecast,
  totalIssues,
}) => {
  const {
    state,
    activeScenario,
    setActiveScenario,
    createScenario,
    duplicateScenario,
    renameScenario,
    deleteScenario,
    lastPostponeImpact,
    undoLastPostpone,
    clearPostponeImpact,
  } = useAppState();

  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [autoBalanceOpen, setAutoBalanceOpen] = useState(false);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createScenario(nameInput || 'Novo Cenário');
    setNameInput('');
    setCreating(false);
  };

  const handleRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (nameInput.trim()) {
      renameScenario(activeScenario.id, nameInput);
    }
    setRenaming(false);
  };

  return (
    <div className="space-y-3 mb-4">
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Cenário:
          </span>

          {renaming ? (
            <form onSubmit={handleRename} className="flex items-center gap-1.5">
              <input
                type="text"
                autoFocus
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-lg border border-indigo-500 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-600 text-white cursor-pointer"
              >
                Salvar
              </button>
              <button
                type="button"
                onClick={() => setRenaming(false)}
                className="px-2 py-1 rounded-lg text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
            </form>
          ) : (
            <select
              value={activeScenario.id}
              onChange={(e) => setActiveScenario(e.target.value)}
              aria-label="Selecionar cenário"
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
            >
              {state.scenarios.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => {
              setNameInput('');
              setCreating((v) => !v);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo
          </button>

          <button
            type="button"
            onClick={() => setAutoBalanceOpen(true)}
            title="Configurar critérios e gerar automaticamente um cenário equilibrando dificuldade (★), prioridades e horários"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Auto-Balancear (★ + Horários)
          </button>

          <button
            type="button"
            onClick={() => duplicateScenario(activeScenario.id)}
            title="Duplicar cenário atual"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Duplicar
          </button>

          <button
            type="button"
            onClick={() => {
              setNameInput(activeScenario.name);
              setRenaming(true);
            }}
            title="Renomear cenário"
            className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>

          {state.scenarios.length > 1 && (
            <button
              type="button"
              onClick={() => deleteScenario(activeScenario.id)}
              title="Excluir cenário"
              className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-rose-500/10 text-zinc-500 hover:text-rose-500 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Summary Badges */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-medium tabular-nums">
            <CalendarCheck2 className="w-3.5 h-3.5" />
            Formatura: <strong>{forecast.graduationTerm}</strong>
          </div>

          {totalIssues > 0 ? (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 font-medium tabular-nums">
              <AlertTriangle className="w-3.5 h-3.5" />
              {totalIssues} alerta(s) de dependência
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-medium">
              Cadeia de pré-requisitos válida
            </div>
          )}
        </div>
      </div>

      {creating && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3 flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            autoFocus
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Nome do novo cenário (ex: Plano Intercâmbio)"
            className="flex-1 min-w-[220px] px-3 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
          >
            Criar Cenário
          </button>
          <button
            type="button"
            onClick={() => setCreating(false)}
            className="px-3 py-1.5 rounded-lg text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            Cancelar
          </button>
        </form>
      )}

      {/* Impact Simulation Banner */}
      {lastPostponeImpact && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Simulação de Adiamento / Reprovação: {lastPostponeImpact.courseCode} movida para o
              semestre seguinte
            </div>
            <div className="text-zinc-700 dark:text-zinc-300">
              Previsão de formatura:{' '}
              <strong className="font-mono">{lastPostponeImpact.result.oldGraduationTerm}</strong>{' '}
              →{' '}
              <strong className="font-mono">{lastPostponeImpact.result.newGraduationTerm}</strong>
              {lastPostponeImpact.result.newlyBroken.length === 0
                ? ' · Nenhuma matéria seguinte foi invalidada.'
                : ` · ${lastPostponeImpact.result.newlyBroken.length} matéria(s) impactada(s):`}
            </div>
            {lastPostponeImpact.result.newlyBroken.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-[11px] text-rose-700 dark:text-rose-300">
                {lastPostponeImpact.result.newlyBroken.map((item, idx) => (
                  <li key={idx}>
                    • <strong>{item.courseCode}</strong> ({item.courseName}) em{' '}
                    <em>{item.semesterLabel}</em>: {item.reasons.join('; ')}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={undoLastPostpone}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Desfazer simulação
            </button>
            <button
              type="button"
              onClick={clearPostponeImpact}
              className="p-1.5 rounded-lg hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 cursor-pointer"
              title="Dispensar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      {autoBalanceOpen && <AutoBalanceModal onClose={() => setAutoBalanceOpen(false)} />}
    </div>
  );
};
