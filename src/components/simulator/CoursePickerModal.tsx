import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, Plus, Search, X } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import { getCourseEligibilityForSemester } from '../../utils/dependencyGraph';
import { matchesSearch } from '../../utils/searchUtils';

interface CoursePickerModalProps {
  semesterId: string;
  semesterIndex: number;
  semesterLabel: string;
  onClose: () => void;
}

export const CoursePickerModal: React.FC<CoursePickerModalProps> = ({
  semesterId,
  semesterIndex,
  semesterLabel,
  onClose,
}) => {
  const { state, activeScenario, addCourseToSemester } = useAppState();
  const [search, setSearch] = useState('');

  const alreadyInScenario = useMemo(() => {
    const map = new Map<string, string>();
    for (const sem of activeScenario.semesters) {
      for (const sel of sem.selectedCourses) {
        map.set(sel.courseCode, sem.termCode);
      }
    }
    return map;
  }, [activeScenario]);

  const candidates = useMemo(() => {
    return state.courses
      .filter((c) => c.status === 'pendente')
      .filter((c) => !alreadyInScenario.has(c.code))
      .filter((c) => matchesSearch(search, c.code, c.name))
      .map((c) => ({
        course: c,
        eligibility: getCourseEligibilityForSemester(
          c,
          semesterIndex,
          state.courses,
          activeScenario
        ),
      }))
      .sort((a, b) => {
        const rank = (s: string) => (s === 'eligible' ? 0 : s === 'needs_coreq' ? 1 : 2);
        const rDiff = rank(a.eligibility.status) - rank(b.eligibility.status);
        if (rDiff !== 0) return rDiff;
        return a.course.recommendedPeriod - b.course.recommendedPeriod;
      });
  }, [state.courses, alreadyInScenario, search, semesterIndex, activeScenario]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Adicionar Disciplina em {semesterLabel}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Matérias pendentes ainda não alocadas neste cenário.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-zinc-200 dark:border-zinc-800">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código ou nome..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
            />
          </div>
        </div>

        <div className="overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/70 flex-1">
          {candidates.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              Nenhuma disciplina pendente disponível para adicionar.
            </div>
          ) : (
            candidates.map(({ course, eligibility }) => (
              <div
                key={course.code}
                className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {course.code}
                    </span>
                    <span className="text-[11px] text-zinc-400 tabular-nums">
                      {course.recommendedPeriod}º Per · {course.credits.total} cr
                    </span>
                    {eligibility.status === 'eligible' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        Elegível
                      </span>
                    )}
                    {eligibility.status === 'needs_coreq' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
                        <AlertCircle className="w-2.5 h-2.5" />
                        Co-req: {eligibility.missingCoreqs.join(', ')}
                      </span>
                    )}
                    {eligibility.status === 'blocked' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-500">
                        <Lock className="w-2.5 h-2.5" />
                        Falta {eligibility.missingPrereqs.join(', ')}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-zinc-600 dark:text-zinc-400 truncate mt-0.5">
                    {course.name}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => addCourseToSemester(semesterId, course.code)}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
