import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  PauseCircle,
  Plus,
  PlusCircle,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { Course, PlannedSemester } from '../../types';
import type { CourseValidationIssue } from '../../utils/dependencyGraph';
import { formatDifficultyValue } from '../../utils/storage';

interface SemesterColumnProps {
  semester: PlannedSemester;
  semesterIndex: number;
  totalSemesters: number;
  coursesMap: Map<string, Course>;
  issuesMap: Map<string, CourseValidationIssue[]>;
  onOpenPicker: () => void;
  onDragStartCourse: (courseCode: string, fromSemesterId: string) => void;
  onDropOnSemester: (toSemesterId: string) => void;
}

export const SemesterColumn: React.FC<SemesterColumnProps> = ({
  semester,
  semesterIndex,
  totalSemesters,
  coursesMap,
  issuesMap,
  onOpenPicker,
  onDragStartCourse,
  onDropOnSemester,
}) => {
  const {
    state,
    activeScenario,
    addCourseToSemester,
    removeCourseFromSemester,
    moveCourseBetweenSemesters,
    removeSemester,
    postponeCourseAndSimulate,
    jumpToSemesterBuilder,
  } = useAppState();

  const [dragOver, setDragOver] = useState(false);

  const totalCredits = semester.selectedCourses.reduce((sum, sel) => {
    return sum + (coursesMap.get(sel.courseCode)?.credits.total ?? 0);
  }, 0);
  const theoryCredits = semester.selectedCourses.reduce((sum, sel) => {
    return sum + (coursesMap.get(sel.courseCode)?.credits.theory ?? 0);
  }, 0);
  const practiceCredits = semester.selectedCourses.reduce((sum, sel) => {
    return sum + (coursesMap.get(sel.courseCode)?.credits.practice ?? 0);
  }, 0);

  // Weekly hours approximation: 1 credit = ~1h/week class load (or actual offer slots if assigned)
  const weeklyHours = semester.selectedCourses.reduce((sum, sel) => {
    if (sel.classOfferId) {
      const offer = state.classOffers.find((o) => o.id === sel.classOfferId);
      if (offer && offer.slots.length > 0) {
        return (
          sum +
          offer.slots.reduce((s, slot) => s + (slot.endMinutes - slot.startMinutes) / 60, 0)
        );
      }
    }
    const c = coursesMap.get(sel.courseCode);
    return sum + (c ? c.credits.theory + c.credits.practice : 0);
  }, 0);

  const getSelectedDifficulty = (sel: PlannedSemester['selectedCourses'][number]): number => {
    if (sel.classOfferId) {
      const offer = state.classOffers.find((o) => o.id === sel.classOfferId);
      if (typeof offer?.difficultyOverride === 'number') {
        return offer.difficultyOverride;
      }
    }
    return coursesMap.get(sel.courseCode)?.difficulty ?? 3;
  };

  const totalDifficulty =
    Math.round(
      semester.selectedCourses.reduce((sum, sel) => sum + getSelectedDifficulty(sel), 0) * 10
    ) / 10;
  const avgDifficulty =
    semester.selectedCourses.length > 0
      ? Math.round((totalDifficulty / semester.selectedCourses.length) * 10) / 10
      : 0;
  const hardCount = semester.selectedCourses.filter(
    (sel) => getSelectedDifficulty(sel) >= 4
  ).length;
  const isHeavyDifficulty = avgDifficulty >= 4 || hardCount >= 3;

  const maxWarn = state.settings.maxCreditsWarning;
  const maxLimit = state.settings.maxCreditsLimit ?? 32;
  const hasHardLimit = maxLimit > 0;
  const loadRatio = Math.min(
    100,
    Math.round((totalCredits / Math.max(1, hasHardLimit ? maxLimit : maxWarn)) * 100)
  );
  const isOverloaded = hasHardLimit && totalCredits > maxLimit;
  const isNearLimit = !isOverloaded && totalCredits > maxWarn;

  const prevSemester = semesterIndex > 0 ? activeScenario.semesters[semesterIndex - 1] : null;
  const nextSemester =
    semesterIndex < totalSemesters - 1 ? activeScenario.semesters[semesterIndex + 1] : null;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        onDropOnSemester(semester.id);
      }}
      className={`w-76 shrink-0 flex flex-col rounded-xl border transition-colors ${
        dragOver
          ? 'border-indigo-500 bg-indigo-500/5'
          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-100/60 dark:bg-zinc-900/45'
      }`}
    >
      {/* Column Header + Thermometer */}
      <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              {semester.label}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
              {semester.selectedCourses.length} matéria(s) · {Math.round(weeklyHours)}h/sem
              {semester.blockedSlots.length > 0 &&
                ` · ${semester.blockedSlots.length} bloqueio(s)`}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => jumpToSemesterBuilder(semester.id)}
              title="Abrir este semestre no Montador de Grade"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 cursor-pointer"
            >
              <CalendarClock className="w-3 h-3" />
              Grade
            </button>
            {totalSemesters > 1 && (
              <button
                type="button"
                onClick={() => removeSemester(semester.id)}
                title="Remover semestre"
                className="p-1 rounded-md text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Workload Thermometer */}
        <div>
          <div className="flex items-center justify-between text-[11px] tabular-nums mb-1">
            <span className="text-zinc-500 dark:text-zinc-400">
              Carga ({theoryCredits}T + {practiceCredits}P)
            </span>
            <span
              className={`font-semibold ${
                isOverloaded
                  ? 'text-rose-500'
                  : isNearLimit
                    ? 'text-amber-500'
                    : 'text-zinc-700 dark:text-zinc-200'
              }`}
            >
              {totalCredits} / {maxLimit} cr
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                isOverloaded
                  ? 'bg-rose-500'
                  : isNearLimit
                    ? 'bg-amber-500'
                    : 'bg-indigo-500'
              }`}
              style={{ width: `${loadRatio}%` }}
            />
          </div>
          {isOverloaded && (
            <div className="mt-1 text-[10px] font-medium text-rose-500 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              Acima do teto permitido ({maxLimit} créditos)
            </div>
          )}
          {isNearLimit && (
            <div className="mt-1 text-[10px] font-medium text-amber-500 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              Alerta de carga alta: acima de {maxWarn} créditos (teto: {maxLimit})
            </div>
          )}

          {semester.selectedCourses.length > 0 && (
            <div className="mt-1.5 flex items-center justify-between text-[10px] tabular-nums">
              <span
                className={`inline-flex items-center gap-1 font-medium ${
                  isHeavyDifficulty
                    ? 'text-orange-600 dark:text-orange-400'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <Star className="w-3 h-3 fill-current" />
                Média {avgDifficulty.toFixed(1)}★ ({formatDifficultyValue(totalDifficulty)}★ total)
              </span>
              {hardCount > 0 && (
                <span
                  className={`font-medium ${
                    hardCount >= 3
                      ? 'text-rose-500'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {hardCount} difícil(is) 4–5★
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Courses List */}
      <div className="p-2.5 space-y-2 flex-1 min-h-[180px]">
        {semester.selectedCourses.length === 0 ? (
          <div className="h-32 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 flex items-center justify-center text-xs text-zinc-400 text-center px-4">
            Arraste disciplinas para cá ou clique em Adicionar
          </div>
        ) : (
          semester.selectedCourses.map((sel) => {
            const course = coursesMap.get(sel.courseCode);
            const issues = issuesMap.get(sel.courseCode) ?? [];
            const hasIssue = issues.length > 0;
            const assignedOffer = sel.classOfferId
              ? state.classOffers.find((o) => o.id === sel.classOfferId)
              : null;

            return (
              <div
                key={sel.courseCode}
                draggable
                onDragStart={() => onDragStartCourse(sel.courseCode, semester.id)}
                className={`group rounded-xl border p-2.5 bg-white dark:bg-zinc-900/90 transition-all cursor-grab active:cursor-grabbing ${
                  hasIssue
                    ? 'border-rose-500/60 dark:border-rose-500/50 bg-rose-500/5'
                    : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-zinc-900 dark:text-zinc-100">
                        {sel.courseCode}
                      </span>
                      {course && (
                        <span className="text-[10px] text-zinc-400 tabular-nums">
                          {course.credits.total} cr
                        </span>
                      )}
                      {assignedOffer && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-medium truncate max-w-[95px]">
                          {assignedOffer.name}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300 leading-snug mt-0.5">
                      {course?.name ?? sel.courseCode}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeCourseFromSemester(semester.id, sel.courseCode)}
                    title="Remover deste semestre"
                    className="p-1 rounded text-zinc-400 hover:text-rose-500 opacity-70 group-hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Validation Alerts */}
                {issues.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {issues.map((issue, i) => (
                      <div
                        key={i}
                        className="rounded-lg bg-rose-500/10 px-2 py-1 text-[10px] text-rose-600 dark:text-rose-300 flex items-center justify-between gap-1.5"
                      >
                        <span className="flex items-center gap-1 min-w-0">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span className="truncate">{issue.message}</span>
                        </span>
                        {issue.type === 'missing_coreq' && issue.relatedCode && (
                          <button
                            type="button"
                            onClick={() =>
                              addCourseToSemester(semester.id, issue.relatedCode!)
                            }
                            className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-medium cursor-pointer"
                          >
                            <PlusCircle className="w-2.5 h-2.5" />
                            Adicionar {issue.relatedCode}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Quick Actions: Move left / right & Simulate postpone */}
                <div className="mt-2 pt-1.5 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={!prevSemester}
                      onClick={() =>
                        prevSemester &&
                        moveCourseBetweenSemesters(semester.id, prevSemester.id, sel.courseCode)
                      }
                      title="Mover para semestre anterior"
                      className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={!nextSemester}
                      onClick={() =>
                        nextSemester &&
                        moveCourseBetweenSemesters(semester.id, nextSemester.id, sel.courseCode)
                      }
                      title="Mover para próximo semestre"
                      className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => postponeCourseAndSimulate(semesterIndex, sel.courseCode)}
                    title="Simular trancamento ou reprovação nesta disciplina"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 cursor-pointer transition-colors"
                  >
                    <PauseCircle className="w-3 h-3" />
                    Trancar/Reprovar
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add Course Footer */}
      <div className="p-2.5 border-t border-zinc-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={onOpenPicker}
          className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-indigo-500 hover:bg-indigo-500/5 text-zinc-600 dark:text-zinc-300 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Adicionar Disciplina
        </button>
      </div>
    </div>
  );
};
