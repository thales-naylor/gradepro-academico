import React, { useMemo, useState } from 'react';
import { RotateCcw, Search, Sparkles, Star, User, X } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { CourseStatus } from '../../types';
import { formatDifficultyValue } from '../../utils/storage';
import { StarRating, getDifficultyBadgeColors } from '../common/StarRating';

interface DifficultyCalibrationModalProps {
  onClose: () => void;
  onOpenAiDifficulties?: () => void;
}

/**
 * Rapid calibration table for setting 0.5–5.0 ★ difficulties across all courses
 * and optionally overriding per class/professor without opening individual modals.
 */
export const DifficultyCalibrationModal: React.FC<DifficultyCalibrationModalProps> = ({
  onClose,
  onOpenAiDifficulties,
}) => {
  const { state, setCourseDifficulty, updateClassOffer } = useAppState();

  const [search, setSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<CourseStatus | 'all'>('all');
  const [showOffers, setShowOffers] = useState(false);

  const periods = useMemo(() => {
    const set = new Set(state.courses.map((c) => c.recommendedPeriod));
    return Array.from(set).sort((a, b) => a - b);
  }, [state.courses]);

  const offersByCourse = useMemo(() => {
    const map = new Map<string, typeof state.classOffers>();
    for (const o of state.classOffers) {
      if (!map.has(o.courseCode)) map.set(o.courseCode, []);
      map.get(o.courseCode)!.push(o);
    }
    return map;
  }, [state.classOffers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...state.courses]
      .filter((c) => {
        if (periodFilter !== 'all' && c.recommendedPeriod !== periodFilter) return false;
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (q && !c.code.toLowerCase().includes(q) && !c.name.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.recommendedPeriod - b.recommendedPeriod || a.code.localeCompare(b.code));
  }, [state.courses, search, periodFilter, statusFilter]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-4xl h-[86vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Star className="w-4.5 h-4.5 text-amber-500 fill-amber-500" />
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Calibrar Dificuldades (0.5 a 5.0 ★)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Clique na metade esquerda (X.5) ou direita (X.0) de cada estrela para ajustar em segundos.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenAiDifficulties && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAiDifficulties();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Estimar / Importar via IA
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="px-5 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar código ou disciplina..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
            />
          </div>

          <select
            value={periodFilter}
            onChange={(e) =>
              setPeriodFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200"
          >
            <option value="all">Todos períodos</option>
            {periods.map((p) => (
              <option key={p} value={p}>
                {p}º Período
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as CourseStatus | 'all')}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200"
          >
            <option value="all">Todos status</option>
            <option value="pendente">Apenas Pendentes</option>
            <option value="cursando">Cursando</option>
            <option value="concluida">Concluídas</option>
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showOffers}
              onChange={(e) => setShowOffers(e.target.checked)}
              className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
            />
            Mostrar turmas/professores
          </label>
        </div>

        {/* Courses list */}
        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/70">
          {filtered.map((course) => {
            const offers = offersByCourse.get(course.code) ?? [];
            return (
              <div key={course.code} className="px-5 py-2.5 hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        {course.code}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
                        {course.recommendedPeriod}º Per · {course.credits.total} cr
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold tabular-nums ${getDifficultyBadgeColors(
                          course.difficulty
                        )}`}
                      >
                        {formatDifficultyValue(course.difficulty)}★
                      </span>
                    </div>
                    <div className="text-xs text-zinc-700 dark:text-zinc-300 truncate mt-0.5">
                      {course.name}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <StarRating
                      value={course.difficulty}
                      onChange={(val) => setCourseDifficulty(course.code, val)}
                      size="sm"
                      showNumericValue
                    />
                  </div>
                </div>

                {/* Optional per-offer override rows */}
                {showOffers && offers.length > 0 && (
                  <div className="mt-2 ml-4 pl-3 border-l-2 border-zinc-200 dark:border-zinc-800 space-y-1.5">
                    {offers.map((offer) => {
                      const hasOverride = typeof offer.difficultyOverride === 'number';
                      const effective = hasOverride ? offer.difficultyOverride! : course.difficulty;
                      return (
                        <div
                          key={offer.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                            <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                              {offer.name}
                            </span>
                            {offer.professor && (
                              <span className="inline-flex items-center gap-0.5">
                                <User className="w-3 h-3" />
                                {offer.professor}
                              </span>
                            )}
                            <span className="text-[10px] text-zinc-400">
                              {hasOverride ? '(personalizada)' : '(herda padrão)'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <StarRating
                              value={effective}
                              onChange={(val) =>
                                updateClassOffer({ ...offer, difficultyOverride: val })
                              }
                              size="xs"
                              showNumericValue
                            />
                            {hasOverride && (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = { ...offer };
                                  delete next.difficultyOverride;
                                  updateClassOffer(next);
                                }}
                                title="Voltar a herdar dificuldade padrão da disciplina"
                                className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
