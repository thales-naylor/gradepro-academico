import React, { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Library, Loader2, Plus, Search, X } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import {
  buildUniversityElective,
  loadUniversityWideCatalog,
} from '../../data/universities/resolver';
import type { UniversitySubjectsMap } from '../../data/universities/types';
import { matchesSearch } from '../../utils/searchUtils';

const MAX_RESULTS = 60;

interface UniversitySubjectsDrawerProps {
  universityId: string;
  universityName: string;
  onClose: () => void;
}

/**
 * Lets the student pull ANY subject of their university into the flowchart (free elective),
 * not only the ones listed in their own curriculum.
 */
export const UniversitySubjectsDrawer: React.FC<UniversitySubjectsDrawerProps> = ({
  universityId,
  universityName,
  onClose,
}) => {
  const { state, addUniversityCourse, toggleElectiveInStudentPlan } = useAppState();
  const [subjects, setSubjects] = useState<UniversitySubjectsMap | null>(null);
  const [offerCount, setOfferCount] = useState<Map<string, number>>(new Map());
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState('');
  const [onlyWithOffers, setOnlyWithOffers] = useState(true);

  useEffect(() => {
    let cancelled = false;
    loadUniversityWideCatalog(universityId)
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          setLoadError(true);
          return;
        }
        const counts = new Map<string, number>();
        for (const o of data.offers) {
          const code = o.courseCode.trim().toUpperCase();
          counts.set(code, (counts.get(code) ?? 0) + 1);
        }
        setOfferCount(counts);
        setSubjects(data.subjects);
      })
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
  }, [universityId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const courseByCode = useMemo(
    () => new Map(state.courses.map((c) => [c.code, c])),
    [state.courses]
  );

  const filtered = useMemo(() => {
    if (!subjects) return [];
    return Object.values(subjects)
      .filter((s) => !s.isElectiveSlot)
      .filter((s) => !onlyWithOffers || (offerCount.get(s.code) ?? 0) > 0)
      .filter((s) => matchesSearch(search, s.code, s.name))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [subjects, search, onlyWithOffers, offerCount]);

  const handleAdd = (code: string) => {
    const existing = courseByCode.get(code);
    if (existing) {
      // Already in the student's course (e.g. an unselected optative): just pull it into the plan
      if (!existing.inStudentPlan && existing.category !== 'obrigatoria') {
        toggleElectiveInStudentPlan(code);
      }
      return;
    }
    const built = buildUniversityElective(universityId, code, state.settings.currentPeriod || 1);
    if (built) addUniversityCourse(built.course, built.classOffers);
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex justify-end bg-black/55 backdrop-blur-xs"
    >
      <div className="w-full max-w-xl h-[100dvh] bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col pb-safe">
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
              <Library className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                Disciplinas da {universityName}
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Puxe qualquer disciplina da universidade como eletiva livre — mesmo de outro curso.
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

        <div className="px-5 py-3 border-b border-zinc-200 dark:border-zinc-800 space-y-2.5 bg-zinc-50/70 dark:bg-zinc-950/30">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código ou nome (ex.: LET, Mandarim, Cinema)..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
            />
          </div>
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] text-zinc-600 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={onlyWithOffers}
              onChange={(e) => setOnlyWithOffers(e.target.checked)}
              className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
            />
            Só com turmas no período atual
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {loadError ? (
            <div className="py-12 text-center text-xs text-rose-500">
              Não foi possível carregar o catálogo da universidade. Verifique sua conexão.
            </div>
          ) : !subjects ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Carregando disciplinas…
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">
              Nenhuma disciplina encontrada.
            </div>
          ) : (
            filtered.slice(0, MAX_RESULTS).map((s) => {
              const count = offerCount.get(s.code) ?? 0;
              const existing = courseByCode.get(s.code);
              const inFlowchart =
                existing &&
                (existing.category === 'obrigatoria' ||
                  existing.inStudentPlan ||
                  existing.status !== 'pendente');
              const credits = Array.isArray(s.credits) ? s.credits[0] : s.credits.total;
              return (
                <div
                  key={s.code}
                  className={`rounded-xl border p-3 flex items-start justify-between gap-3 ${
                    inFlowchart
                      ? 'border-indigo-500/50 bg-indigo-500/6'
                      : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        {s.code}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">{credits} cr</span>
                      {count > 0 && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
                          <Clock className="w-2.5 h-2.5" />
                          {count} turma(s)
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-medium text-zinc-800 dark:text-zinc-200 leading-snug">
                      {s.name}
                    </div>
                  </div>
                  <div className="shrink-0">
                    {inFlowchart ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                        <Check className="w-3.5 h-3.5" />
                        No Fluxograma
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleAdd(s.code)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400 text-zinc-700 dark:text-zinc-200 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Incluir
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/40 flex items-center justify-between text-xs">
          <span className="text-zinc-500 dark:text-zinc-400">
            {filtered.length > MAX_RESULTS
              ? `Mostrando ${MAX_RESULTS} de ${filtered.length} — refine a busca`
              : `${filtered.length} disciplina(s)`}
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
