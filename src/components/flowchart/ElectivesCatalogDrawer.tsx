import React, { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  Check,
  Clock,
  Plus,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { CourseCategory } from '../../types';
import {
  getCatalogElectives,
  getGenericElectiveSlots,
} from '../../utils/electives';
import { formatDifficultyValue } from '../../utils/storage';
import { getDifficultyBadgeColors } from '../common/StarRating';

interface ElectivesCatalogDrawerProps {
  onClose: () => void;
}

const CAT_LABELS: Record<Exclude<CourseCategory, 'obrigatoria'>, string> = {
  restrita: 'Restrita',
  condicionada: 'Condicionada',
  livre: 'Livre',
};

export const ElectivesCatalogDrawer: React.FC<ElectivesCatalogDrawerProps> = ({ onClose }) => {
  const {
    state,
    toggleElectiveInStudentPlan,
    updateSettings,
  } = useAppState();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | 'restrita' | 'condicionada' | 'livre'>('all');
  const [onlyWithOffers, setOnlyWithOffers] = useState(false);
  const [hideDeactivated, setHideDeactivated] = useState(true);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const offerCountByCourse = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of state.classOffers) {
      if (!o.active) continue;
      map.set(o.courseCode, (map.get(o.courseCode) ?? 0) + 1);
    }
    return map;
  }, [state.classOffers]);

  const catalogElectives = useMemo(
    () => getCatalogElectives(state.courses),
    [state.courses]
  );

  const genericSlots = useMemo(
    () => getGenericElectiveSlots(state.courses),
    [state.courses]
  );

  const chosenOrDoneCount = useMemo(
    () =>
      catalogElectives.filter((c) => c.inStudentPlan || c.status !== 'pendente').length,
    [catalogElectives]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalogElectives
      .filter((c) => {
        if (catFilter !== 'all' && c.category !== catFilter) return false;
        if (hideDeactivated && c.name.toLowerCase().includes('(desativada)')) return false;
        if (onlyWithOffers && (offerCountByCourse.get(c.code) ?? 0) === 0) return false;
        if (q && !c.code.toLowerCase().includes(q) && !c.name.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Chosen / done first, then courses with active offers, then alphabetical
        const aChosen = a.inStudentPlan || a.status !== 'pendente' ? 1 : 0;
        const bChosen = b.inStudentPlan || b.status !== 'pendente' ? 1 : 0;
        if (bChosen !== aChosen) return bChosen - aChosen;
        const aOff = (offerCountByCourse.get(a.code) ?? 0) > 0 ? 1 : 0;
        const bOff = (offerCountByCourse.get(b.code) ?? 0) > 0 ? 1 : 0;
        if (bOff !== aOff) return bOff - aOff;
        return a.name.localeCompare(b.name);
      });
  }, [catalogElectives, search, catFilter, hideDeactivated, onlyWithOffers, offerCountByCourse]);

  const requiredQuota = state.settings.requiredElectivesCount ?? 0;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex justify-end bg-black/55 backdrop-blur-xs"
    >
      <div className="w-full max-w-xl h-[100dvh] bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col pb-safe">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <BookMarked className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                Eletivas &amp; Optativas ({chosenOrDoneCount} escolhidas · {catalogElectives.length} no catálogo)
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Escolha só as que você quer cursar — o resto fica guardado aqui sem poluir seu Fluxograma.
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

        {/* Auto-Balancer Elective Quota Control */}
        <div className="px-5 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-indigo-500/5 space-y-2">
          {genericSlots.length > 0 ? (
            <div className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-300">
              <Sparkles className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
              <div>
                Seu curso já tem <strong>{genericSlots.length} vaga(s) de eletiva</strong> no
                Fluxograma. Cada eletiva real que você incluir abaixo substitui automaticamente uma
                dessas vagas no Auto-Balanceador!
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-zinc-700 dark:text-zinc-300 flex items-start gap-2 flex-1 min-w-[200px]">
                <Sparkles className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                    Quantas eletivas você precisa fazer no total?
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Se você escolher menos que isso manualmente, o Auto-Balanceador escolhe as
                    restantes automaticamente (priorizando as que têm horário compatível!).
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={requiredQuota}
                  onChange={(e) =>
                    updateSettings({
                      requiredElectivesCount: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-16 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono font-bold text-center"
                />
                <span className="text-[11px] text-zinc-500">eletivas</span>
              </div>
            </div>
          )}
        </div>

        {/* Search & Filters */}
        <div className="px-5 py-3 border-b border-zinc-200 dark:border-zinc-800 space-y-2.5 bg-zinc-50/70 dark:bg-zinc-950/30">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código ou nome da optativa..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden bg-white dark:bg-zinc-900">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'restrita', label: 'Restritas' },
                  { id: 'condicionada', label: 'Condic.' },
                  { id: 'livre', label: 'Livres' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCatFilter(t.id)}
                  className={`px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                    catFilter === t.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 text-zinc-600 dark:text-zinc-300">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyWithOffers}
                  onChange={(e) => setOnlyWithOffers(e.target.checked)}
                  className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                />
                Só com turmas
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideDeactivated}
                  onChange={(e) => setHideDeactivated(e.target.checked)}
                  className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                />
                Ocultar desativadas
              </label>
            </div>
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">
              Nenhuma optativa encontrada com estes filtros.
            </div>
          ) : (
            filtered.map((course) => {
              const offerCount = offerCountByCourse.get(course.code) ?? 0;
              const isSelected = Boolean(course.inStudentPlan);
              const isAlreadyDoneOrDoing = course.status !== 'pendente';

              return (
                <div
                  key={course.code}
                  className={`rounded-xl border p-3 flex items-start justify-between gap-3 transition-colors ${
                    isSelected || isAlreadyDoneOrDoing
                      ? 'border-indigo-500/50 bg-indigo-500/6'
                      : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        {course.code}
                      </span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-sky-500/12 text-sky-700 dark:text-sky-300">
                        {CAT_LABELS[course.category as Exclude<CourseCategory, 'obrigatoria'>] ??
                          course.category}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">
                        {course.credits.total} cr
                      </span>
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded border text-[10px] font-medium ${getDifficultyBadgeColors(
                          course.difficulty
                        )}`}
                      >
                        <Star className="w-2.5 h-2.5 fill-current" />
                        {formatDifficultyValue(course.difficulty)}
                      </span>
                      {offerCount > 0 && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
                          <Clock className="w-2.5 h-2.5" />
                          {offerCount} turma(s)
                        </span>
                      )}
                    </div>

                    <div className="text-xs font-medium text-zinc-800 dark:text-zinc-200 leading-snug">
                      {course.name}
                    </div>

                    {course.prerequisites.length > 0 && (
                      <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                        Pré-requisitos:{' '}
                        <span className="font-mono">{course.prerequisites.join(', ')}</span>
                      </div>
                    )}
                  </div>

                  <div className="shrink-0">
                    {isAlreadyDoneOrDoing ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                        <Check className="w-3.5 h-3.5" />
                        {course.status === 'concluida' ? 'Concluída' : 'Cursando'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleElectiveInStudentPlan(course.code)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                            : 'border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400 text-zinc-700 dark:text-zinc-200'
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            No Fluxograma
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            Incluir
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/40 flex items-center justify-between text-xs">
          <span className="text-zinc-500 dark:text-zinc-400">
            Exibindo {filtered.length} de {catalogElectives.length} optativas
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
};
