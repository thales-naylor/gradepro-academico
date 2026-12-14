import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Copy,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  User,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { ClassOffer } from '../../types';
import { formatMinutes, uid } from '../../utils/semesterUtils';
import { findInternalOverlaps } from '../../utils/slotParser';
import { formatDifficultyValue } from '../../utils/storage';
import { StarRating, getDifficultyBadgeColors } from '../common/StarRating';
import { ClassOfferFormModal } from './ClassOfferFormModal';
import { CourseOffersGrid } from './CourseOffersGrid';

export const ClassOffersTab: React.FC = () => {
  const {
    state,
    activeCatalog,
    setActiveTab,
    focusedCourseForClasses,
    setFocusedCourseForClasses,
    setCourseDifficulty,
    addClassOffer,
    deleteClassOffer,
    toggleClassOfferActive,
  } = useAppState();

  const [search, setSearch] = useState('');
  const [onlyWithOffers, setOnlyWithOffers] = useState(false);
  const [selectedCode, setSelectedCode] = useState<string>(
    focusedCourseForClasses ?? state.courses[0]?.code ?? ''
  );
  const [mobileDetailOpen, setMobileDetailOpen] = useState<boolean>(
    Boolean(focusedCourseForClasses)
  );
  const [editingOffer, setEditingOffer] = useState<ClassOffer | null | undefined>(undefined);
  const [hoveredOfferId, setHoveredOfferId] = useState<string | null>(null);

  useEffect(() => {
    if (focusedCourseForClasses) {
      setSelectedCode(focusedCourseForClasses);
      setMobileDetailOpen(true);
      setFocusedCourseForClasses(null);
    }
  }, [focusedCourseForClasses, setFocusedCourseForClasses]);

  const offerCountByCourse = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of state.classOffers) {
      map.set(o.courseCode, (map.get(o.courseCode) ?? 0) + 1);
    }
    return map;
  }, [state.classOffers]);

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.courses
      .filter((c) => {
        if (onlyWithOffers && (offerCountByCourse.get(c.code) ?? 0) === 0) return false;
        if (!q) return true;
        return c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const countDiff =
          (offerCountByCourse.get(b.code) ?? 0) - (offerCountByCourse.get(a.code) ?? 0);
        if (onlyWithOffers && countDiff !== 0) return countDiff;
        return a.recommendedPeriod - b.recommendedPeriod || a.code.localeCompare(b.code);
      });
  }, [state.courses, search, onlyWithOffers, offerCountByCourse]);

  const selectedCourse = useMemo(
    () => state.courses.find((c) => c.code === selectedCode) ?? state.courses[0],
    [state.courses, selectedCode]
  );

  const courseOffers = useMemo(
    () =>
      state.classOffers.filter((o) => o.courseCode === (selectedCourse?.code ?? '')),
    [state.classOffers, selectedCourse?.code]
  );

  return (
    <div className="space-y-4">
      {/* Catalog Configuration Banner */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <Clock className="w-4 h-4 text-indigo-500 shrink-0" />
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
            Catálogo de Horários & Turmas — {activeCatalog.shortName}
          </span>
          <span className="text-zinc-500 dark:text-zinc-400 hidden sm:inline">
            (configuração geral das ofertas do curso usadas no Planejador e Otimizador)
          </span>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('plan')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Voltar ao Plano
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left Sidebar: Course Selector (Master view on mobile < lg) */}
      <div
        className={`${
          mobileDetailOpen ? 'hidden lg:flex' : 'flex'
        } lg:col-span-4 xl:col-span-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 flex-col max-h-[calc(100dvh-210px)] lg:max-h-[calc(100vh-140px)]`}
      >
        <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Disciplinas ({filteredCourses.length})
            </h2>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyWithOffers}
                onChange={(e) => setOnlyWithOffers(e.target.checked)}
                className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
              />
              Com turmas
            </label>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar disciplina..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
            />
          </div>
        </div>

        <div className="overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/70 flex-1">
          {filteredCourses.map((c) => {
            const count = offerCountByCourse.get(c.code) ?? 0;
            const isSelected = selectedCourse?.code === c.code;
            return (
              <button
                key={c.code}
                type="button"
                onClick={() => {
                  setSelectedCode(c.code);
                  setMobileDetailOpen(true);
                }}
                className={`w-full text-left px-3 py-3 lg:py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-indigo-500/10 border-l-2 border-indigo-500'
                    : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {c.code}
                    </span>
                    <span className="text-[10px] text-zinc-400">{c.recommendedPeriod}º Per.</span>
                  </div>
                  <div className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                    {c.name}
                  </div>
                </div>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums ${
                    count > 0
                      ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content: Offers for Selected Course (Detail view on mobile < lg) */}
      <div
        className={`${
          mobileDetailOpen ? 'block' : 'hidden lg:block'
        } lg:col-span-8 xl:col-span-9 space-y-4`}
      >
        {/* Mobile Back to Course List Bar */}
        <div className="lg:hidden flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMobileDetailOpen(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Todas as disciplinas
          </button>
          <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            {courseOffers.length} turma(s)
          </span>
        </div>

        {selectedCourse && (
          <>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                    {selectedCourse.code}
                  </span>
                  <h1 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    {selectedCourse.name}
                  </h1>
                </div>
                <div className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-3">
                  <span>{selectedCourse.recommendedPeriod}º Período recomendado</span>
                  <span>
                    Créditos: {selectedCourse.credits.total}-{selectedCourse.credits.theory}-
                    {selectedCourse.credits.practice}
                  </span>
                  <span>{courseOffers.length} turma(s) cadastrada(s)</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span>Dificuldade geral:</span>
                    <StarRating
                      value={selectedCourse.difficulty}
                      onChange={(val) => setCourseDifficulty(selectedCourse.code, val)}
                      size="xs"
                      showNumericValue
                    />
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setEditingOffer(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nova Turma
              </button>
            </div>

            {courseOffers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-white/50 dark:bg-zinc-900/30 p-10 text-center">
                <Clock className="w-8 h-8 text-zinc-400 mx-auto mb-2" />
                <div className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  Nenhuma turma cadastrada para {selectedCourse.code}
                </div>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                  Cadastre uma ou mais opções de turma (inclusive com múltiplos blocos no mesmo
                  dia) para incluí-la no Montador de Grade e no Otimizador Automático.
                </p>
                <button
                  type="button"
                  onClick={() => setEditingOffer(null)}
                  className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Cadastrar Primeira Turma
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <CourseOffersGrid
                  offers={courseOffers}
                  showSaturday={state.settings.showSaturday}
                  hoveredOfferId={hoveredOfferId}
                  onHoverOffer={setHoveredOfferId}
                  onSelectOffer={(off) => setEditingOffer(off)}
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {courseOffers.map((offer) => {
                    const overlaps = findInternalOverlaps(offer.slots);
                    const isHighlighted = hoveredOfferId === offer.id;
                    return (
                      <div
                        key={offer.id}
                        onMouseEnter={() => setHoveredOfferId(offer.id)}
                        onMouseLeave={() => setHoveredOfferId(null)}
                        className={`rounded-xl border p-4 transition-all ${
                          isHighlighted
                            ? 'border-indigo-500 ring-1 ring-indigo-500/35 bg-white dark:bg-zinc-900'
                            : offer.active
                              ? 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80'
                              : 'border-zinc-200/70 dark:border-zinc-800/50 bg-zinc-50 dark:bg-zinc-900/30 opacity-65'
                        }`}
                      >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                              {offer.name}
                            </h3>
                            <span
                              className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                                offer.active
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                              }`}
                            >
                              {offer.active ? 'Ativa' : 'Inativa'}
                            </span>
                            {typeof offer.difficultyOverride === 'number' && (
                              <span
                                title={`Dificuldade específica desta turma (padrão da matéria: ${formatDifficultyValue(
                                  selectedCourse.difficulty
                                )}★)`}
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-medium tabular-nums ${getDifficultyBadgeColors(
                                  offer.difficultyOverride
                                )}`}
                              >
                                <Star className="w-2.5 h-2.5 fill-current" />
                                {formatDifficultyValue(offer.difficultyOverride)} (turma)
                              </span>
                            )}
                          </div>
                          {offer.professor && (
                            <div className="mt-1 flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                              <User className="w-3 h-3" />
                              {offer.professor}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleClassOfferActive(offer.id)}
                            className="px-2 py-1 rounded-md text-[11px] font-medium border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 cursor-pointer"
                          >
                            {offer.active ? 'Desativar' : 'Ativar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const duplicated = addClassOffer({
                                courseCode: offer.courseCode,
                                name: `${offer.name} (2)`,
                                professor: offer.professor,
                                notes: offer.notes,
                                difficultyOverride: offer.difficultyOverride,
                                slots: offer.slots.map((s) => ({ ...s, id: uid('slot') })),
                                active: offer.active,
                              });
                              setEditingOffer(duplicated);
                            }}
                            title="Duplicar turma (ideal para criar outra turma com a mesma teórica)"
                            className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingOffer(offer)}
                            title="Editar turma"
                            className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteClassOffer(offer.id)}
                            title="Excluir turma"
                            className="p-1.5 rounded-md hover:bg-rose-500/10 text-zinc-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {overlaps.length > 0 && (
                        <div className="mt-2 rounded-lg bg-rose-500/10 border border-rose-500/30 px-2.5 py-1.5 text-[11px] text-rose-500 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          Sobreposição interna nos horários desta turma!
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {offer.slots.map((s) => (
                          <div
                            key={s.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono tabular-nums text-zinc-800 dark:text-zinc-200"
                          >
                            <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                              {s.day}
                            </span>
                            <span>
                              {formatMinutes(s.startMinutes)}–{formatMinutes(s.endMinutes)}
                            </span>
                            {s.type && (
                              <span className="font-sans text-[10px] px-1.5 py-0.2 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                                {s.type}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>

                      {offer.notes && (
                        <p className="mt-2.5 text-xs text-zinc-500 dark:text-zinc-400">
                          {offer.notes}
                        </p>
                      )}
                    </div>
                  );
                })}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {editingOffer !== undefined && selectedCourse && (
        <ClassOfferFormModal
          courseCode={selectedCourse.code}
          offer={editingOffer}
          onClose={() => setEditingOffer(undefined)}
        />
      )}
    </div>
    </div>
  );
};
