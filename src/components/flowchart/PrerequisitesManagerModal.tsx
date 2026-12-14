import React, { useMemo, useState } from 'react';
import { AlertTriangle, GitBranch, Search, X } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import { getDescendants } from '../../utils/dependencyGraph';

interface PrerequisitesManagerModalProps {
  onClose: () => void;
}

/**
 * Fast manual prerequisites & corequisites configurator so students can fix
 * outdated curriculum dependencies (e.g., removing a dropped prereq) in 1 click.
 */
export const PrerequisitesManagerModal: React.FC<PrerequisitesManagerModalProps> = ({
  onClose,
}) => {
  const { state, updateCourseDependencies } = useAppState();

  const sortedCourses = useMemo(
    () =>
      [...state.courses].sort(
        (a, b) => a.recommendedPeriod - b.recommendedPeriod || a.code.localeCompare(b.code)
      ),
    [state.courses]
  );

  const [courseSearch, setCourseSearch] = useState('');
  const [depSearch, setDepSearch] = useState('');
  const [selectedCode, setSelectedCode] = useState<string>(sortedCourses[0]?.code ?? '');

  const filteredList = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return sortedCourses;
    return sortedCourses.filter(
      (c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
    );
  }, [sortedCourses, courseSearch]);

  const selectedCourse = useMemo(
    () => state.courses.find((c) => c.code === selectedCode) ?? sortedCourses[0] ?? null,
    [state.courses, selectedCode, sortedCourses]
  );

  // Detect descendants to warn before creating circular dependencies
  const descendantSet = useMemo(() => {
    if (!selectedCourse) return new Set<string>();
    return getDescendants(selectedCourse.code, state.courses).allDependents;
  }, [selectedCourse, state.courses]);

  const candidateDeps = useMemo(() => {
    if (!selectedCourse) return [];
    const q = depSearch.trim().toLowerCase();
    return sortedCourses
      .filter((c) => c.code !== selectedCourse.code)
      .filter(
        (c) => !q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
      );
  }, [sortedCourses, selectedCourse, depSearch]);

  const togglePrereq = (targetCode: string) => {
    if (!selectedCourse) return;
    const has = selectedCourse.prerequisites.includes(targetCode);
    const nextPrereqs = has
      ? selectedCourse.prerequisites.filter((p) => p !== targetCode)
      : [...selectedCourse.prerequisites, targetCode];
    const nextCoreqs = has
      ? selectedCourse.corequisites
      : selectedCourse.corequisites.filter((co) => co !== targetCode);
    updateCourseDependencies(selectedCourse.code, nextPrereqs, nextCoreqs);
  };

  const toggleCoreq = (targetCode: string) => {
    if (!selectedCourse) return;
    const has = selectedCourse.corequisites.includes(targetCode);
    const nextCoreqs = has
      ? selectedCourse.corequisites.filter((co) => co !== targetCode)
      : [...selectedCourse.corequisites, targetCode];
    const nextPrereqs = has
      ? selectedCourse.prerequisites
      : selectedCourse.prerequisites.filter((p) => p !== targetCode);
    updateCourseDependencies(selectedCourse.code, nextPrereqs, nextCoreqs);
  };

  const coursesByCode = useMemo(
    () => new Map(state.courses.map((c) => [c.code, c])),
    [state.courses]
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-4xl h-[85vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4.5 h-4.5 text-amber-500" />
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Configurar Pré-requisitos & Co-requisitos Manualmente
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Corrija requisitos desatualizados em 1 clique — as mudanças ficam salvas no seu perfil.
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

        {/* Two-column body */}
        <div className="grid grid-cols-1 md:grid-cols-12 flex-1 min-h-0">
          {/* Left: Courses */}
          <div className="md:col-span-4 border-r border-zinc-200 dark:border-zinc-800 flex flex-col min-h-0">
            <div className="p-3 border-b border-zinc-200 dark:border-zinc-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                  placeholder="Filtrar disciplina..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/70 flex-1">
              {filteredList.map((c) => {
                const isSelected = selectedCourse?.code === c.code;
                const reqCount = c.prerequisites.length + c.corequisites.length;
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setSelectedCode(c.code)}
                    className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-500/12 border-l-2 border-indigo-500'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {c.code}
                        </span>
                        <span className="text-[10px] text-zinc-400">{c.recommendedPeriod}º</span>
                      </div>
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                        {c.name}
                      </div>
                    </div>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                      {reqCount} req
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Dependencies editor for selected course */}
          <div className="md:col-span-8 flex flex-col min-h-0 p-4 space-y-3">
            {selectedCourse ? (
              <>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400 mr-2">
                        {selectedCourse.code}
                      </span>
                      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {selectedCourse.name}
                      </span>
                    </div>
                    {(selectedCourse.prerequisites.length > 0 ||
                      selectedCourse.corequisites.length > 0) && (
                      <button
                        type="button"
                        onClick={() => updateCourseDependencies(selectedCourse.code, [], [])}
                        className="text-[11px] font-medium text-rose-500 hover:underline cursor-pointer shrink-0"
                      >
                        Limpar todos
                      </button>
                    )}
                  </div>

                  {/* Current Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {selectedCourse.prerequisites.length === 0 &&
                    selectedCourse.corequisites.length === 0 ? (
                      <span className="text-xs text-zinc-400">
                        Sem pré-requisitos ou co-requisitos (matéria livre).
                      </span>
                    ) : (
                      <>
                        {selectedCourse.prerequisites.map((code) => (
                          <span
                            key={`pre-${code}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-medium"
                          >
                            <span className="font-mono font-bold">{code}</span>
                            <span className="text-[10px] opacity-80">
                              ({coursesByCode.get(code)?.name ?? 'Pré'})
                            </span>
                            <button
                              type="button"
                              onClick={() => togglePrereq(code)}
                              title={`Remover pré-requisito ${code}`}
                              className="ml-0.5 hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                        {selectedCourse.corequisites.map((code) => (
                          <span
                            key={`co-${code}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-xs font-medium"
                          >
                            <span className="text-[10px] uppercase font-semibold">Co:</span>
                            <span className="font-mono font-bold">{code}</span>
                            <button
                              type="button"
                              onClick={() => toggleCoreq(code)}
                              title={`Remover co-requisito ${code}`}
                              className="ml-0.5 hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </>
                    )}
                  </div>
                </div>

                {/* Search candidates */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={depSearch}
                    onChange={(e) => setDepSearch(e.target.value)}
                    placeholder="Buscar matéria para adicionar/remover como requisito..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div className="flex-1 overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {candidateDeps.map((cand) => {
                    const isPre = selectedCourse.prerequisites.includes(cand.code);
                    const isCo = selectedCourse.corequisites.includes(cand.code);
                    const wouldCycle = !isPre && !isCo && descendantSet.has(cand.code);
                    return (
                      <div
                        key={cand.code}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                            {cand.code}
                          </span>{' '}
                          <span className="text-zinc-500 dark:text-zinc-400">
                            — {cand.name} ({cand.recommendedPeriod}º)
                          </span>
                          {wouldCycle && (
                            <span
                              title="Esta disciplina já depende da matéria selecionada (criaria ciclo)"
                              className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] text-amber-600 dark:text-amber-400"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              ciclo
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => togglePrereq(cand.code)}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                              isPre
                                ? 'bg-amber-500 text-white'
                                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                            }`}
                          >
                            Pré-req
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleCoreq(cand.code)}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                              isCo
                                ? 'bg-indigo-600 text-white'
                                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                            }`}
                          >
                            Co-req
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-zinc-400">
                Nenhuma disciplina cadastrada neste curso ainda.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
