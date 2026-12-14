import React, { useState } from 'react';
import { CalendarCheck2, ChevronDown, ChevronUp, Flame, Sparkles } from 'lucide-react';
import type { CourseCategory } from '../../types';
import type { CreditSummary, GraduationForecast } from '../../utils/dependencyGraph';

interface ProgressDashboardProps {
  creditSummary: CreditSummary;
  forecast: GraduationForecast;
  scenarioName: string;
}

const CATEGORY_META: {
  key: CourseCategory;
  label: string;
  barClass: string;
}[] = [
  { key: 'obrigatoria', label: 'Obrigatórias', barClass: 'bg-emerald-500' },
  { key: 'restrita', label: 'Esc. Restrita', barClass: 'bg-sky-500' },
  { key: 'condicionada', label: 'Esc. Condicionada', barClass: 'bg-violet-500' },
  { key: 'livre', label: 'Esc. Livre', barClass: 'bg-amber-500' },
];

export const ProgressDashboard: React.FC<ProgressDashboardProps> = ({
  creditSummary,
  forecast,
  scenarioName,
}) => {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const { overall, byCategory } = creditSummary;
  const pctCompleted =
    overall.total > 0 ? Math.round((overall.completed / overall.total) * 100) : 0;
  const pctInProgress =
    overall.total > 0 ? Math.round((overall.inProgress / overall.total) * 100) : 0;
  const pctPlanned =
    overall.total > 0 ? Math.round((overall.planned / overall.total) * 100) : 0;

  return (
    <div className="mb-3 sm:mb-4 space-y-2.5">
      {/* Compact Mobile Summary Strip (< sm) — prevents 450px vertical clutter before first course */}
      <div className="sm:hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
            {pctCompleted}% concluído{' '}
            <span className="font-normal text-zinc-500 dark:text-zinc-400">
              · {overall.completed}/{overall.total} cr
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileExpanded((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
          >
            {mobileExpanded ? 'Ocultar' : 'Detalhes'}
            {mobileExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="mt-1.5 h-2 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden flex">
          <div className="bg-emerald-500 transition-all duration-300" style={{ width: `${pctCompleted}%` }} />
          <div className="bg-sky-500 transition-all duration-300" style={{ width: `${pctInProgress}%` }} />
          <div className="bg-indigo-500/70 transition-all duration-300" style={{ width: `${pctPlanned}%` }} />
        </div>

        <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
          <span>
            Formatura: <strong className="text-zinc-900 dark:text-zinc-100">{forecast.graduationTerm}</strong>
          </span>
          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
            <Flame className="w-3 h-3" />
            Crítico: {forecast.criticalPathLength} sem.
          </span>
        </div>
      </div>

      {/* Full Dashboard (always visible on sm+, toggleable on mobile) */}
      <div
        className={`${
          mobileExpanded ? 'grid' : 'hidden sm:grid'
        } grid-cols-1 lg:grid-cols-12 gap-3`}
      >
      {/* Overall Credits Card */}
      <div className="lg:col-span-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-3.5">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Progresso Total de Créditos
          </span>
          <span className="text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
            {overall.completed} / {overall.total}{' '}
            <span className="text-xs font-normal text-zinc-500">({pctCompleted}%)</span>
          </span>
        </div>

        <div className="h-2.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden flex">
          <div
            className="bg-emerald-500 transition-all duration-300"
            style={{ width: `${pctCompleted}%` }}
            title={`Concluídos: ${overall.completed} cr`}
          />
          <div
            className="bg-sky-500 transition-all duration-300"
            style={{ width: `${pctInProgress}%` }}
            title={`Cursando: ${overall.inProgress} cr`}
          />
          <div
            className="bg-indigo-500/70 transition-all duration-300"
            style={{ width: `${pctPlanned}%` }}
            title={`Planejados: ${overall.planned} cr`}
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Concluídos: <strong className="text-zinc-800 dark:text-zinc-200">{overall.completed}</strong>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-sky-500" />
            Cursando: <strong className="text-zinc-800 dark:text-zinc-200">{overall.inProgress}</strong>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-indigo-500/80" />
            Planejados: <strong className="text-zinc-800 dark:text-zinc-200">{overall.planned}</strong>
          </span>
        </div>
      </div>

      {/* Category Progress Bars */}
      <div className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3">
        {CATEGORY_META.map((cat) => {
          const stat = byCategory[cat.key];
          const pct = stat.total > 0 ? Math.min(100, Math.round((stat.completed / stat.total) * 100)) : 0;
          return (
            <div key={cat.key} className="flex flex-col justify-between">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
                {cat.label}
              </div>
              <div className="mt-1 text-xs font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                {stat.completed}
                <span className="text-zinc-400 font-normal">/{stat.total} cr</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                <div
                  className={`h-full ${cat.barClass} transition-all duration-300`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Graduation Forecast & Critical Path */}
      <div className="lg:col-span-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-3.5 flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
            <CalendarCheck2 className="w-3.5 h-3.5 text-indigo-500" />
            Previsão de Formatura
          </span>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 truncate max-w-[120px]">
            {scenarioName}
          </span>
        </div>

        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <div className="text-lg font-bold tracking-tight tabular-nums text-zinc-900 dark:text-zinc-50">
            {forecast.graduationTerm}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
            {forecast.remainingSemesters === 0
              ? 'Concluído!'
              : `${forecast.remainingSemesters} ${
                  forecast.remainingSemesters === 1 ? 'semestre' : 'semestres'
                } restantes`}
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
            <Flame className="w-3 h-3" />
            Caminho crítico: {forecast.criticalPathLength} sem.
          </span>
          {forecast.unallocatedCount > 0 ? (
            <span className="text-rose-500 dark:text-rose-400 font-medium tabular-nums">
              {forecast.unallocatedCount} sem alocação
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
              <Sparkles className="w-3 h-3" />
              Tudo alocado
            </span>
          )}
        </div>
      </div>
      </div>
    </div>
  );
};
