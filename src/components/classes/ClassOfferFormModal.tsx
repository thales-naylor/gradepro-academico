import React, { useMemo, useState } from 'react';
import { AlertTriangle, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { ClassOffer, DayOfWeek, DifficultyLevel, SlotType, TimeSlot } from '../../types';
import { DAY_ORDER, formatMinutes, parseTimeToMinutes, uid } from '../../utils/semesterUtils';
import { findInternalOverlaps, parseQuickSlots } from '../../utils/slotParser';
import { formatDifficultyValue } from '../../utils/storage';
import { StarRating } from '../common/StarRating';

interface ClassOfferFormModalProps {
  courseCode: string;
  offer: ClassOffer | null; // null => create new
  onClose: () => void;
  onSaved?: (offer: ClassOffer) => void;
}

export const ClassOfferFormModal: React.FC<ClassOfferFormModalProps> = ({
  courseCode,
  offer,
  onClose,
  onSaved,
}) => {
  const { state, addClassOffer, updateClassOffer } = useAppState();
  const isNew = offer === null;
  const parentCourse = state.courses.find((c) => c.code === courseCode);
  const courseDefaultDifficulty = parentCourse?.difficulty ?? 3;

  const [name, setName] = useState(offer?.name ?? 'Turma A');
  const [professor, setProfessor] = useState(offer?.professor ?? '');
  const [notes, setNotes] = useState(offer?.notes ?? '');
  const [active, setActive] = useState(offer?.active ?? true);
  const [useCustomDifficulty, setUseCustomDifficulty] = useState<boolean>(
    typeof offer?.difficultyOverride === 'number'
  );
  const [difficultyOverride, setDifficultyOverride] = useState<DifficultyLevel>(
    offer?.difficultyOverride ?? courseDefaultDifficulty
  );
  const [slots, setSlots] = useState<TimeSlot[]>(
    offer?.slots.length
      ? offer.slots
      : [
          {
            id: uid('slot'),
            day: 'TER',
            startMinutes: 10 * 60,
            endMinutes: 12 * 60,
            type: 'Teórica',
          },
        ]
  );

  const [quickText, setQuickText] = useState('');
  const [formError, setFormError] = useState('');

  const parsedQuick = useMemo(() => parseQuickSlots(quickText), [quickText]);
  const internalOverlaps = useMemo(() => findInternalOverlaps(slots), [slots]);

  const handleApplyQuickText = () => {
    if (parsedQuick.slots.length === 0) return;
    setSlots(parsedQuick.slots);
    setFormError('');
  };

  const handleAddSlot = () => {
    setSlots((prev) => [
      ...prev,
      {
        id: uid('slot'),
        day: 'QUI',
        startMinutes: 10 * 60,
        endMinutes: 12 * 60,
        type: 'Teórica',
      },
    ]);
  };

  const handleUpdateSlot = (
    slotId: string,
    patch: Partial<TimeSlot>
  ) => {
    setSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, ...patch } : s))
    );
  };

  const handleRemoveSlot = (slotId: string) => {
    setSlots((prev) => prev.filter((s) => s.id !== slotId));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Informe o nome da turma (ex: Turma A, EL1).');
      return;
    }
    if (slots.length === 0) {
      setFormError('Adicione pelo menos 1 bloco de horário.');
      return;
    }
    for (const s of slots) {
      if (s.endMinutes <= s.startMinutes) {
        setFormError(
          `O horário final deve ser maior que o inicial (${s.day} ${formatMinutes(
            s.startMinutes
          )}–${formatMinutes(s.endMinutes)}).`
        );
        return;
      }
    }

    const resolvedOverride = useCustomDifficulty ? difficultyOverride : undefined;

    if (isNew) {
      const created = addClassOffer({
        courseCode,
        name: cleanName,
        professor: professor.trim() || undefined,
        notes: notes.trim() || undefined,
        difficultyOverride: resolvedOverride,
        slots,
        active,
      });
      onSaved?.(created);
    } else {
      const updated: ClassOffer = {
        ...offer,
        courseCode,
        name: cleanName,
        professor: professor.trim() || undefined,
        notes: notes.trim() || undefined,
        difficultyOverride: resolvedOverride,
        slots,
        active,
      };
      updateClassOffer(updated);
      onSaved?.(updated);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {isNew ? `Nova Turma — ${courseCode}` : `Editar ${offer.name} — ${courseCode}`}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Uma turma é atômica e pode conter múltiplos blocos em dias ou turnos distintos.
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {formError && (
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Nome / Código da Turma
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ex: Turma A (EL1)"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Professor(a) (opcional)
              </label>
              <input
                type="text"
                value={professor}
                onChange={(e) => setProfessor(e.target.value)}
                placeholder="ex: Prof. Ricardo"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Observações (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ex: Sala H-204, laboratório quinzenal"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
            <div className="pt-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600 focus:ring-indigo-500"
                />
                Turma ativa (visível no otimizador)
              </label>
            </div>
          </div>

          {/* Optional Per-Class / Professor Difficulty Override */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCustomDifficulty}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseCustomDifficulty(checked);
                    if (checked && offer?.difficultyOverride == null) {
                      setDifficultyOverride(courseDefaultDifficulty);
                    }
                  }}
                  className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600 focus:ring-indigo-500"
                />
                Dificuldade específica desta turma/professor
              </label>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Padrão da matéria: <strong>{formatDifficultyValue(courseDefaultDifficulty)}★</strong>
              </span>
            </div>

            {useCustomDifficulty && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-200/70 dark:border-zinc-800/70">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Clique na metade esquerda (X.5) ou direita (X.0) da estrela:
                </span>
                <StarRating
                  value={difficultyOverride}
                  onChange={setDifficultyOverride}
                  size="md"
                  showLabel
                />
              </div>
            )}
          </div>

          {/* Quick Text Parser */}
          <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                <Sparkles className="w-3.5 h-3.5" />
                Cadastro Rápido por Texto (Parser)
              </div>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Ex: TER 10-12, QUI 10-12, QUI 13-15 (Lab)
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder="Cole ou digite: SEG 08:00-10:00; QUA 08:00-10:00; QUA 14-16 (Lab)"
                className="flex-1 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono text-zinc-900 dark:text-zinc-100"
              />
              <button
                type="button"
                disabled={parsedQuick.slots.length === 0}
                onClick={handleApplyQuickText}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white cursor-pointer transition-colors shrink-0"
              >
                Aplicar Blocos
              </button>
            </div>

            {quickText.trim() && (
              <div className="space-y-1.5">
                {parsedQuick.slots.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {parsedQuick.slots.map((s) => (
                      <span
                        key={s.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-mono"
                      >
                        {s.day} {formatMinutes(s.startMinutes)}–{formatMinutes(s.endMinutes)}{' '}
                        <span className="font-sans opacity-80">({s.type})</span>
                      </span>
                    ))}
                  </div>
                )}
                {parsedQuick.errors.map((err, i) => (
                  <div key={i} className="text-[11px] text-rose-500">
                    {err}
                  </div>
                ))}
                {parsedQuick.hasInternalOverlap && (
                  <div className="text-[11px] text-amber-500 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Atenção: há sobreposição de horários entre os blocos digitados.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Structured Slots Editor */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Blocos de Horário da Turma ({slots.length})
              </span>
              <button
                type="button"
                onClick={handleAddSlot}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar Bloco
              </button>
            </div>

            {internalOverlaps.length > 0 && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Sobreposição interna detectada entre blocos desta mesma turma (
                  {internalOverlaps
                    .map(
                      ([a, b]) =>
                        `${a.day} ${formatMinutes(a.startMinutes)}–${formatMinutes(
                          a.endMinutes
                        )} vs ${formatMinutes(b.startMinutes)}–${formatMinutes(b.endMinutes)}`
                    )
                    .join('; ')}
                  ).
                </span>
              </div>
            )}

            <div className="space-y-2">
              {slots.map((slot) => (
                <div
                  key={slot.id}
                  className="grid grid-cols-12 gap-2 items-center rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-2.5"
                >
                  <div className="col-span-3 sm:col-span-2">
                    <select
                      value={slot.day}
                      onChange={(e) =>
                        handleUpdateSlot(slot.id, { day: e.target.value as DayOfWeek })
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-900 dark:text-zinc-100"
                    >
                      {DAY_ORDER.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-span-4 sm:col-span-3">
                    <input
                      type="time"
                      value={formatMinutes(slot.startMinutes)}
                      onChange={(e) => {
                        const mins = parseTimeToMinutes(e.target.value);
                        if (mins !== null) handleUpdateSlot(slot.id, { startMinutes: mins });
                      }}
                      className="w-full px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono text-zinc-900 dark:text-zinc-100"
                    />
                  </div>

                  <div className="col-span-4 sm:col-span-3">
                    <input
                      type="time"
                      value={formatMinutes(slot.endMinutes)}
                      onChange={(e) => {
                        const mins = parseTimeToMinutes(e.target.value);
                        if (mins !== null) handleUpdateSlot(slot.id, { endMinutes: mins });
                      }}
                      className="w-full px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono text-zinc-900 dark:text-zinc-100"
                    />
                  </div>

                  <div className="col-span-10 sm:col-span-3">
                    <select
                      value={slot.type ?? 'Teórica'}
                      onChange={(e) =>
                        handleUpdateSlot(slot.id, { type: e.target.value as SlotType })
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
                    >
                      <option value="Teórica">Teórica</option>
                      <option value="Prática">Prática</option>
                      <option value="Lab">Lab</option>
                    </select>
                  </div>

                  <div className="col-span-2 sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleRemoveSlot(slot.id)}
                      disabled={slots.length <= 1}
                      title="Remover bloco"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-500 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer"
            >
              {isNew ? 'Criar Turma' : 'Salvar Turma'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
