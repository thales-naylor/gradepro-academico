import React, { useState } from 'react';
import { Clock, Flame, Lock, MoreHorizontal, Pencil, Pin, Star, Unlock, X } from 'lucide-react';
import type { Course } from '../../types';
import type { FlowchartCourseEvaluation } from '../../utils/dependencyGraph';
import { formatDifficultyValue } from '../../utils/storage';
import { getDifficultyBadgeColors } from '../common/StarRating';

export type HoverHighlightRole = 'none' | 'hovered' | 'ancestor' | 'dependent' | 'dimmed';

interface CourseCardProps {
  course: Course;
  evaluation: FlowchartCourseEvaluation;
  unlockCount: number;
  isCritical: boolean;
  highlightCritical: boolean;
  hoverRole: HoverHighlightRole;
  isPinned: boolean;
  offerCount: number;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onTogglePin: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onClickCycleStatus: () => void;
  onEdit: (e: React.MouseEvent) => void;
  onOpenClasses: (e: React.MouseEvent) => void;
}

const CATEGORY_TAG: Record<Course['category'], { label: string; cls: string }> = {
  obrigatoria: {
    label: 'OBR',
    cls: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400',
  },
  restrita: {
    label: 'REST',
    cls: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  condicionada: {
    label: 'COND',
    cls: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  },
  livre: {
    label: 'LIV',
    cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
};

export const CourseCard: React.FC<CourseCardProps> = ({
  course,
  evaluation,
  unlockCount,
  isCritical,
  highlightCritical,
  hoverRole,
  isPinned,
  offerCount,
  onMouseEnter,
  onMouseLeave,
  onTogglePin,
  onContextMenu,
  onClickCycleStatus,
  onEdit,
  onOpenClasses,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { visualState, plannedTerm, missingPrereqs, inProgressPrereqs, missingCredits } =
    evaluation;

  let containerStyle = '';
  if (visualState === 'concluida') {
    containerStyle =
      'bg-emerald-500/10 dark:bg-emerald-500/12 border-emerald-500/50 dark:border-emerald-500/45 text-zinc-900 dark:text-zinc-100';
  } else if (visualState === 'cursando') {
    containerStyle =
      'bg-sky-500/10 dark:bg-sky-500/15 border-sky-500/60 dark:border-sky-400/60 text-zinc-900 dark:text-zinc-100';
  } else if (visualState === 'planejada') {
    containerStyle =
      'bg-indigo-500/10 dark:bg-indigo-500/15 border-indigo-500/55 dark:border-indigo-400/55 text-zinc-900 dark:text-zinc-100';
  } else if (visualState === 'liberada') {
    containerStyle =
      'bg-white dark:bg-zinc-900 border-zinc-400 dark:border-zinc-500 shadow-xs text-zinc-900 dark:text-zinc-100';
  } else {
    // bloqueada
    containerStyle =
      'bg-zinc-50 dark:bg-zinc-900/45 border-zinc-200 dark:border-zinc-800/80 opacity-60 hover:opacity-95 text-zinc-700 dark:text-zinc-300';
  }

  let ringClass = '';
  if (hoverRole === 'hovered') {
    ringClass = 'ring-2 ring-indigo-500/90 opacity-100!';
  } else if (hoverRole === 'ancestor') {
    ringClass =
      'ring-2 ring-amber-400/90 dark:ring-amber-400/85 border-amber-400! bg-amber-500/10! opacity-100!';
  } else if (hoverRole === 'dependent') {
    ringClass =
      'ring-2 ring-cyan-400/90 dark:ring-cyan-400/85 border-cyan-400! bg-cyan-500/10! opacity-100!';
  } else if (hoverRole === 'dimmed') {
    ringClass = 'opacity-45!';
  } else if (highlightCritical && isCritical) {
    ringClass = 'ring-2 ring-amber-500/80 border-amber-500/80!';
  }

  const tooltipReasons: string[] = [];
  if (missingPrereqs.length > 0) {
    tooltipReasons.push(`Falta concluir: ${missingPrereqs.join(', ')}`);
  }
  if (inProgressPrereqs.length > 0) {
    tooltipReasons.push(`Cursando agora: ${inProgressPrereqs.join(', ')}`);
  }
  if (missingCredits > 0) {
    tooltipReasons.push(`Faltam ${missingCredits} créditos concluídos`);
  }

  const tooltipText =
    visualState === 'bloqueada' && tooltipReasons.length > 0
      ? `${tooltipReasons.join(' · ')} · Botão direito trava dependências`
      : `${course.code} — Clique para alternar status · Botão direito trava dependências`;

  return (
    <div
      data-state={visualState}
      data-critical={highlightCritical && isCritical ? 'true' : 'false'}
      data-hover-role={hoverRole}
      data-pinned={isPinned ? 'true' : 'false'}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onContextMenu={onContextMenu}
      onClick={onClickCycleStatus}
      title={tooltipText}
      className={`gp-course-card group relative rounded-xl border p-2.5 transition-[opacity,box-shadow,border-color,background-color] duration-200 cursor-pointer select-none ${containerStyle} ${ringClass}`}
    >
      {/* Floating Dependency Pill (no layout shift!) */}
      {hoverRole === 'ancestor' && (
        <span className="pointer-events-none absolute -top-2 right-2 z-10 px-1.5 py-0.5 rounded-full text-[9px] font-semibold tracking-tight bg-amber-500 text-white shadow-xs">
          Pré-req
        </span>
      )}
      {hoverRole === 'dependent' && (
        <span className="pointer-events-none absolute -top-2 right-2 z-10 px-1.5 py-0.5 rounded-full text-[9px] font-semibold tracking-tight bg-cyan-600 text-white shadow-xs">
          Desbloqueia
        </span>
      )}
      {isPinned && (
        <span className="pointer-events-none absolute -top-2 right-2 z-10 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-semibold tracking-tight bg-indigo-600 text-white shadow-xs">
          <Pin className="w-2.5 h-2.5" />
          Fixada
        </span>
      )}

      {/* Top row: Code + Status/Planned Badge + Quick Hover Actions */}
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono text-[11px] font-semibold tracking-tight truncate">
            {course.code}
          </span>
          <span
            className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${CATEGORY_TAG[course.category].cls}`}
          >
            {CATEGORY_TAG[course.category].label}
          </span>
        </div>

        {/* Desktop Hover / Pinned action buttons */}
        <div
          className={`hidden md:flex items-center gap-0.5 transition-opacity ${
            isPinned ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={onTogglePin}
            title={
              isPinned
                ? 'Desafixar dependências (Esc ou clique direito)'
                : 'Fixar pré-requisitos e dependentes (ou clique direito)'
            }
            className={`p-1 rounded transition-colors cursor-pointer ${
              isPinned
                ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                : 'hover:bg-zinc-200/80 dark:hover:bg-zinc-700/80 text-zinc-500 dark:text-zinc-300'
            }`}
          >
            <Pin className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onOpenClasses}
            title={`Gerenciar turmas (${offerCount})`}
            className="p-1 rounded hover:bg-zinc-200/80 dark:hover:bg-zinc-700/80 text-zinc-500 dark:text-zinc-300 cursor-pointer"
          >
            <Clock className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onEdit}
            title="Editar disciplina / pré-requisitos"
            className="p-1 rounded hover:bg-zinc-200/80 dark:hover:bg-zinc-700/80 text-zinc-500 dark:text-zinc-300 cursor-pointer"
          >
            <Pencil className="w-3 h-3" />
          </button>
        </div>

        {/* Mobile Touch Controls: always-visible Pin + clean ⋯ quick-action menu */}
        <div className="flex md:hidden items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onTogglePin}
            aria-label={isPinned ? 'Desafixar dependências' : 'Ver pré-requisitos'}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              isPinned
                ? 'bg-indigo-600 text-white'
                : 'bg-zinc-100/80 dark:bg-zinc-800/80 text-zinc-500 dark:text-zinc-300'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMobileMenuOpen((v) => !v);
            }}
            aria-label="Mais ações da disciplina"
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              mobileMenuOpen
                ? 'bg-indigo-600 text-white'
                : 'bg-zinc-100/80 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300'
            }`}
          >
            {mobileMenuOpen ? (
              <X className="w-3.5 h-3.5" />
            ) : (
              <MoreHorizontal className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Course Name */}
      <div className="mt-1 text-xs font-medium leading-snug line-clamp-2 min-h-[2rem]">
        {course.name}
      </div>

      {/* Bottom meta row */}
      <div className="mt-2 flex items-center justify-between gap-1 text-[10px] tabular-nums">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-zinc-500 dark:text-zinc-400">
            {course.credits.total}-{course.credits.theory}-{course.credits.practice}
          </span>
          <span
            title={`Dificuldade: ${formatDifficultyValue(course.difficulty)}/5 estrelas (clique no lápis para alterar)`}
            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border font-medium ${getDifficultyBadgeColors(
              course.difficulty
            )}`}
          >
            <Star className="w-2.5 h-2.5 fill-current" />
            {formatDifficultyValue(course.difficulty)}
          </span>
        </div>

        <div className="flex items-center gap-1 flex-wrap justify-end">
          {isCritical && (
            <span
              title="Faz parte do Caminho Crítico até a formatura"
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-medium"
            >
              <Flame className="w-2.5 h-2.5" />
              Crítica
            </span>
          )}

          {unlockCount > 0 && (
            <span
              title={`Desbloqueia direta e indiretamente ${unlockCount} disciplina(s)`}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-medium"
            >
              <Unlock className="w-2.5 h-2.5 text-zinc-400" />
              Destrava {unlockCount}
            </span>
          )}
        </div>
      </div>

      {/* State Badge Strip */}
      <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px]">
        {visualState === 'concluida' && (
          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
            ● Concluída
          </span>
        )}
        {visualState === 'cursando' && (
          <span className="font-semibold text-sky-600 dark:text-sky-400">
            ● Cursando agora
          </span>
        )}
        {visualState === 'planejada' && (
          <span className="font-semibold text-indigo-600 dark:text-indigo-400">
            ● Planejada: {plannedTerm}
          </span>
        )}
        {visualState === 'liberada' && (
          <span className="font-semibold text-zinc-700 dark:text-zinc-200">
            ○ Liberada
          </span>
        )}
        {visualState === 'bloqueada' && (
          <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400 truncate">
            <Lock className="w-2.5 h-2.5 shrink-0" />
            <span className="truncate">
              {missingPrereqs.length > 0
                ? `Falta ${missingPrereqs.join(', ')}`
                : inProgressPrereqs.length > 0
                  ? `Cursando ${inProgressPrereqs.join(', ')}`
                  : `${missingCredits} cr`}
            </span>
          </span>
        )}

        {course.corequisites.length > 0 && (
          <span
            title={`Co-requisito: ${course.corequisites.join(', ')}`}
            className="text-[9px] px-1 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 font-mono shrink-0"
          >
            co:{course.corequisites.join(',')}
          </span>
        )}
      </div>

      {/* Mobile On-Demand Quick Action Bar (only visible when user taps ⋯) */}
      {mobileMenuOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="md:hidden mt-2.5 pt-2 border-t border-zinc-200/80 dark:border-zinc-800 grid grid-cols-2 gap-1.5"
        >
          <button
            type="button"
            onClick={(e) => {
              setMobileMenuOpen(false);
              onOpenClasses(e);
            }}
            className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-[11px] font-semibold cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5 text-indigo-500" />
            Turmas ({offerCount})
          </button>
          <button
            type="button"
            onClick={(e) => {
              setMobileMenuOpen(false);
              onEdit(e);
            }}
            className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-[11px] font-semibold cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-amber-500" />
            Editar / ★
          </button>
        </div>
      )}
    </div>
  );
};
