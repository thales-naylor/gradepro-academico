import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  MousePointerClick,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type {
  ClassOffer,
  DayOfWeek,
  DifficultyLevel,
  SlotType,
  TimeSlot,
} from '../../types';
import {
  DAY_ORDER,
  DAY_SHORT_LABELS,
  formatMinutes,
  parseTimeToMinutes,
  uid,
} from '../../utils/semesterUtils';
import { findInternalOverlaps, parseQuickSlots } from '../../utils/slotParser';
import { formatDifficultyValue } from '../../utils/storage';
import { StarRating } from '../common/StarRating';

interface ClassOfferFormModalProps {
  courseCode: string;
  offer: ClassOffer | null; // null => create new
  onClose: () => void;
  onSaved?: (offer: ClassOffer) => void;
}

const START_HOUR = 7;
const END_HOUR = 22;
const BASE_STEP = 30;

function cellKey(day: DayOfWeek, startMin: number): string {
  return `${day}:${startMin}`;
}

function slotsToCellMap(slots: TimeSlot[]): Map<string, SlotType> {
  const map = new Map<string, SlotType>();
  for (const s of slots) {
    const type: SlotType = s.type ?? 'Teórica';
    const start = Math.max(START_HOUR * 60, Math.floor(s.startMinutes / BASE_STEP) * BASE_STEP);
    const end = Math.min(END_HOUR * 60, Math.ceil(s.endMinutes / BASE_STEP) * BASE_STEP);
    for (let m = start; m < end; m += BASE_STEP) {
      map.set(cellKey(s.day, m), type);
    }
  }
  return map;
}

function cellMapToSlots(map: Map<string, SlotType>): TimeSlot[] {
  const result: TimeSlot[] = [];
  for (const day of DAY_ORDER) {
    let runStart: number | null = null;
    let runEnd: number | null = null;
    let runType: SlotType | null = null;

    const flush = () => {
      if (runStart !== null && runEnd !== null && runType !== null) {
        result.push({
          id: uid('slot'),
          day,
          startMinutes: runStart,
          endMinutes: runEnd,
          type: runType,
        });
      }
      runStart = null;
      runEnd = null;
      runType = null;
    };

    for (let m = START_HOUR * 60; m < END_HOUR * 60; m += BASE_STEP) {
      const t = map.get(cellKey(day, m));
      if (!t) {
        flush();
        continue;
      }
      if (runStart !== null && runEnd === m && runType === t) {
        runEnd = m + BASE_STEP;
      } else {
        flush();
        runStart = m;
        runEnd = m + BASE_STEP;
        runType = t;
      }
    }
    flush();
  }
  return result;
}

const BRUSH_META: Record<
  SlotType,
  { label: string; short: string; cellCls: string; pillCls: string }
> = {
  Teórica: {
    label: 'Teórica',
    short: 'T',
    cellCls: 'bg-indigo-600 dark:bg-indigo-500 text-white',
    pillCls: 'border-indigo-500/40 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300',
  },
  Prática: {
    label: 'Prática',
    short: 'P',
    cellCls: 'bg-emerald-600 dark:bg-emerald-500 text-white',
    pillCls: 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  },
  Lab: {
    label: 'Lab',
    short: 'L',
    cellCls: 'bg-amber-500 dark:bg-amber-500 text-white',
    pillCls: 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300',
  },
};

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

  const siblingOffers = useMemo(
    () =>
      state.classOffers.filter(
        (o) => o.courseCode === courseCode && o.id !== (offer?.id ?? '')
      ),
    [state.classOffers, courseCode, offer?.id]
  );

  const [name, setName] = useState(() => {
    if (offer?.name) return offer.name;
    return `Turma ${String.fromCharCode(65 + Math.min(25, siblingOffers.length))}`;
  });
  const [professor, setProfessor] = useState(offer?.professor ?? '');
  const [notes, setNotes] = useState(offer?.notes ?? '');
  const [active, setActive] = useState(offer?.active ?? true);
  const [useCustomDifficulty, setUseCustomDifficulty] = useState<boolean>(
    typeof offer?.difficultyOverride === 'number'
  );
  const [difficultyOverride, setDifficultyOverride] = useState<DifficultyLevel>(
    offer?.difficultyOverride ?? courseDefaultDifficulty
  );
  const [slots, setSlots] = useState<TimeSlot[]>(() => (offer?.slots ? [...offer.slots] : []));

  // Visual drag-to-paint grid state
  const [brush, setBrush] = useState<SlotType>('Teórica');
  const [stepMinutes, setStepMinutes] = useState<60 | 30>(60);
  const [includeSaturday, setIncludeSaturday] = useState<boolean>(
    () => state.settings.showSaturday || Boolean(offer?.slots.some((s) => s.day === 'SAB'))
  );
  const [dragState, setDragState] = useState<{
    mode: 'paint' | 'erase';
    startDayIdx: number;
    startRowIdx: number;
    curDayIdx: number;
    curRowIdx: number;
  } | null>(null);

  // Collapsible text/manual section
  const [showManualTools, setShowManualTools] = useState(false);
  const [quickText, setQuickText] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const days: DayOfWeek[] = useMemo(
    () =>
      includeSaturday
        ? ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
        : ['SEG', 'TER', 'QUA', 'QUI', 'SEX'],
    [includeSaturday]
  );

  const rowStarts = useMemo(() => {
    const list: number[] = [];
    for (let m = START_HOUR * 60; m < END_HOUR * 60; m += stepMinutes) {
      list.push(m);
    }
    return list;
  }, [stepMinutes]);

  const baseCellMap = useMemo(() => slotsToCellMap(slots), [slots]);

  // Sibling reference cells so user can see where other classes of this course meet
  const siblingRefByCell = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const sib of siblingOffers) {
      for (const s of sib.slots) {
        const start = Math.max(START_HOUR * 60, Math.floor(s.startMinutes / BASE_STEP) * BASE_STEP);
        const end = Math.min(END_HOUR * 60, Math.ceil(s.endMinutes / BASE_STEP) * BASE_STEP);
        for (let m = start; m < end; m += BASE_STEP) {
          const k = cellKey(s.day, m);
          const arr = map.get(k) ?? [];
          if (!arr.includes(sib.name)) arr.push(sib.name);
          map.set(k, arr);
        }
      }
    }
    return map;
  }, [siblingOffers]);

  const getKeysForRow = (day: DayOfWeek, startMin: number): string[] =>
    stepMinutes === 60
      ? [cellKey(day, startMin), cellKey(day, startMin + 30)]
      : [cellKey(day, startMin)];

  const effectiveCellMap = useMemo(() => {
    if (!dragState) return baseCellMap;
    const next = new Map(baseCellMap);
    const minD = Math.min(dragState.startDayIdx, dragState.curDayIdx);
    const maxD = Math.max(dragState.startDayIdx, dragState.curDayIdx);
    const minR = Math.min(dragState.startRowIdx, dragState.curRowIdx);
    const maxR = Math.max(dragState.startRowIdx, dragState.curRowIdx);

    for (let d = minD; d <= maxD; d++) {
      const day = days[d];
      if (!day) continue;
      for (let r = minR; r <= maxR; r++) {
        const startMin = rowStarts[r];
        if (startMin === undefined) continue;
        for (const k of getKeysForRow(day, startMin)) {
          if (dragState.mode === 'paint') next.set(k, brush);
          else next.delete(k);
        }
      }
    }
    return next;
  }, [baseCellMap, dragState, days, rowStarts, stepMinutes, brush]);

  useEffect(() => {
    if (!dragState) return;
    const onPointerMove = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(
        '[data-paint-cell="offer"]'
      );
      if (!el) return;
      const dIdx = Number(el.dataset.dayIdx);
      const rIdx = Number(el.dataset.rowIdx);
      if (Number.isInteger(dIdx) && Number.isInteger(rIdx)) {
        setDragState((prev) =>
          prev && (prev.curDayIdx !== dIdx || prev.curRowIdx !== rIdx)
            ? { ...prev, curDayIdx: dIdx, curRowIdx: rIdx }
            : prev
        );
      }
    };
    const onPointerUp = () => {
      setSlots(cellMapToSlots(effectiveCellMap));
      setDragState(null);
      setFormError('');
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [dragState, effectiveCellMap]);

  const handleCellPointerDown = (dayIdx: number, rowIdx: number, e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const day = days[dayIdx];
    const startMin = rowStarts[rowIdx];
    if (!day || startMin === undefined) return;
    const keys = getKeysForRow(day, startMin);
    const alreadySameBrush = keys.every((k) => baseCellMap.get(k) === brush);
    setDragState({
      mode: alreadySameBrush ? 'erase' : 'paint',
      startDayIdx: dayIdx,
      startRowIdx: rowIdx,
      curDayIdx: dayIdx,
      curRowIdx: rowIdx,
    });
  };

  const handleCellPointerEnter = (dayIdx: number, rowIdx: number) => {
    if (!dragState) return;
    setDragState((prev) =>
      prev ? { ...prev, curDayIdx: dayIdx, curRowIdx: rowIdx } : null
    );
  };

  const handleCopyTheoreticalFrom = (sibOfferId: string) => {
    const source = siblingOffers.find((o) => o.id === sibOfferId);
    if (!source) return;
    const theoreticals = source.slots.filter((s) => (s.type ?? 'Teórica') === 'Teórica');
    const toCopy = theoreticals.length > 0 ? theoreticals : source.slots;
    const merged = new Map(baseCellMap);
    for (const s of toCopy) {
      const start = Math.max(START_HOUR * 60, Math.floor(s.startMinutes / BASE_STEP) * BASE_STEP);
      const end = Math.min(END_HOUR * 60, Math.ceil(s.endMinutes / BASE_STEP) * BASE_STEP);
      for (let m = start; m < end; m += BASE_STEP) {
        merged.set(cellKey(s.day, m), s.type ?? 'Teórica');
      }
    }
    setSlots(cellMapToSlots(merged));
    setFormError('');
  };

  const parsedQuick = useMemo(() => parseQuickSlots(quickText), [quickText]);
  const internalOverlaps = useMemo(() => findInternalOverlaps(slots), [slots]);

  const handleApplyQuickText = () => {
    if (parsedQuick.slots.length === 0) return;
    setSlots(parsedQuick.slots);
    setFormError('');
  };

  const handleAddManualSlot = () => {
    setSlots((prev) => [
      ...prev,
      {
        id: uid('slot'),
        day: 'TER',
        startMinutes: 10 * 60,
        endMinutes: 12 * 60,
        type: brush,
      },
    ]);
  };

  const handleUpdateSlot = (slotId: string, patch: Partial<TimeSlot>) => {
    setSlots((prev) => prev.map((s) => (s.id === slotId ? { ...s, ...patch } : s)));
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
      setFormError('Pinte pelo menos 1 horário na grade abaixo.');
      return;
    }
    for (const s of slots) {
      if (s.endMinutes <= s.startMinutes) {
        setFormError(
          `Horário final deve ser maior que o inicial (${s.day} ${formatMinutes(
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

  const liveSlots = dragState ? cellMapToSlots(effectiveCellMap) : slots;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col rounded-none sm:rounded-2xl border-0 sm:border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {isNew ? `Nova Turma — ${courseCode}` : `Editar ${offer.name} — ${courseCode}`}
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
              <MousePointerClick className="w-3 h-3 shrink-0" />
              Escolha o pincel (Teórica / Prática / Lab) e toque ou arraste na grade.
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

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
            {formError && (
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                {formError}
              </div>
            )}

            {/* Compact Metadata Row */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Turma
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="ex: EL1"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Professor(a) (opcional)
                </label>
                <input
                  type="text"
                  value={professor}
                  onChange={(e) => setProfessor(e.target.value)}
                  placeholder="ex: Prof. Ricardo"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Obs. (opcional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Sala / Lab..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <div className="sm:col-span-2 pb-1.5">
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                  />
                  Ativa
                </label>
              </div>
            </div>

            {/* Brush Bar + Copy Theoretical Shortcut + Grid Settings */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 mr-0.5">
                  Pincel:
                </span>
                {(['Teórica', 'Prática', 'Lab'] as SlotType[]).map((t) => {
                  const isActive = brush === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setBrush(t)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                        isActive
                          ? `${BRUSH_META[t].cellCls} border-transparent shadow-xs`
                          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400'
                      }`}
                    >
                      {BRUSH_META[t].label}
                    </button>
                  );
                })}

                {siblingOffers.length > 0 && (
                  <div className="inline-flex items-center gap-1 ml-1 pl-2 border-l border-zinc-200 dark:border-zinc-700">
                    <Copy className="w-3 h-3 text-indigo-500 shrink-0" />
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          handleCopyTheoreticalFrom(e.target.value);
                          e.target.value = '';
                        }
                      }}
                      className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px] text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      <option value="">Copiar teórica de...</option>
                      {siblingOffers.map((sib) => (
                        <option key={sib.id} value={sib.id}>
                          {sib.name}
                          {sib.professor ? ` (${sib.professor})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {slots.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSlots([])}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[11px] cursor-pointer"
                  >
                    <Eraser className="w-3 h-3" /> Limpar
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 text-[11px]">
                <label className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSaturday}
                    onChange={(e) => setIncludeSaturday(e.target.checked)}
                    className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                  />
                  Sáb
                </label>

                <div className="inline-flex rounded-md border border-zinc-200 dark:border-zinc-700 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setStepMinutes(60)}
                    className={`px-2 py-0.5 font-mono cursor-pointer ${
                      stepMinutes === 60
                        ? 'bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900'
                        : 'bg-white dark:bg-zinc-900 text-zinc-500'
                    }`}
                  >
                    1h
                  </button>
                  <button
                    type="button"
                    onClick={() => setStepMinutes(30)}
                    className={`px-2 py-0.5 font-mono cursor-pointer ${
                      stepMinutes === 30
                        ? 'bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900'
                        : 'bg-white dark:bg-zinc-900 text-zinc-500'
                    }`}
                  >
                    30m
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Drag-to-Paint Schedule Grid */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden touch-paint-grid">
              <div
                className="grid border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60"
                style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` }}
              >
                <div className="py-1.5 text-[10px] font-mono text-zinc-400 text-center border-r border-zinc-200 dark:border-zinc-800">
                  Hora
                </div>
                {days.map((day) => (
                  <div
                    key={day}
                    className="py-1.5 text-xs font-semibold text-center text-zinc-700 dark:text-zinc-200 border-r last:border-r-0 border-zinc-200 dark:border-zinc-800"
                  >
                    {DAY_SHORT_LABELS[day]}
                  </div>
                ))}
              </div>

              <div className={stepMinutes === 30 ? 'max-h-[360px] overflow-y-auto' : ''}>
                {rowStarts.map((startMin, rowIdx) => {
                  const isWholeHour = startMin % 60 === 0;
                  return (
                    <div
                      key={startMin}
                      className={`grid border-b last:border-b-0 ${
                        isWholeHour
                          ? 'border-zinc-200/80 dark:border-zinc-800/80'
                          : 'border-zinc-100 dark:border-zinc-800/40'
                      }`}
                      style={{
                        gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))`,
                      }}
                    >
                      <div className="px-1 text-[10px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums text-center border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/30 flex items-center justify-center">
                        {formatMinutes(startMin)}
                      </div>

                      {days.map((day, dayIdx) => {
                        const keys = getKeysForRow(day, startMin);
                        const paintedType =
                          keys.map((k) => effectiveCellMap.get(k)).find(Boolean) ?? null;
                        const sibNames = keys.flatMap((k) => siblingRefByCell.get(k) ?? []);
                        const uniqueSibs = Array.from(new Set(sibNames));

                        return (
                          <div
                            key={day}
                            data-paint-cell="offer"
                            data-day-idx={dayIdx}
                            data-row-idx={rowIdx}
                            onPointerDown={(e) => handleCellPointerDown(dayIdx, rowIdx, e)}
                            onPointerEnter={() => handleCellPointerEnter(dayIdx, rowIdx)}
                            className={`border-r last:border-r-0 border-zinc-200/70 dark:border-zinc-800/70 cursor-crosshair transition-colors flex items-center justify-center px-1 overflow-hidden ${
                              stepMinutes === 60 ? 'h-8 sm:h-6' : 'h-6 sm:h-4.5'
                            } ${
                              paintedType
                                ? BRUSH_META[paintedType].cellCls
                                : uniqueSibs.length > 0
                                  ? 'bg-zinc-100/90 dark:bg-zinc-800/60 hover:bg-indigo-500/20'
                                  : 'bg-white dark:bg-zinc-900 hover:bg-indigo-500/12'
                            }`}
                          >
                            {paintedType ? (
                              <span className="text-[9px] font-semibold tracking-tight truncate">
                                {BRUSH_META[paintedType].label}
                              </span>
                            ) : uniqueSibs.length > 0 ? (
                              <span className="text-[8px] font-mono text-zinc-400 dark:text-zinc-500 truncate">
                                {uniqueSibs.slice(0, 2).join('/')}
                              </span>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Live Selected Intervals Strip */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 px-3 py-2 flex flex-wrap items-center gap-1.5 text-[11px]">
              {liveSlots.length === 0 ? (
                <span className="text-zinc-400">
                  Arraste na grade acima para definir os horários desta turma.
                </span>
              ) : (
                <>
                  <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                    Horários ({liveSlots.length}):
                  </span>
                  {liveSlots.map((s) => (
                    <span
                      key={s.id}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[10px] ${
                        BRUSH_META[s.type ?? 'Teórica'].pillCls
                      }`}
                    >
                      {s.day} {formatMinutes(s.startMinutes)}–{formatMinutes(s.endMinutes)} (
                      {s.type ?? 'Teórica'})
                      <button
                        type="button"
                        onClick={() => handleRemoveSlot(s.id)}
                        className="hover:opacity-70 cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                </>
              )}
            </div>

            {internalOverlaps.length > 0 && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/35 px-3 py-2 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Atenção: há sobreposição interna entre blocos desta turma.
              </div>
            )}

            {/* Optional Per-Class Difficulty Override */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/40 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCustomDifficulty}
                  onChange={(e) => {
                    setUseCustomDifficulty(e.target.checked);
                    if (e.target.checked && offer?.difficultyOverride == null) {
                      setDifficultyOverride(courseDefaultDifficulty);
                    }
                  }}
                  className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                />
                Dificuldade específica desta turma/professor (padrão:{' '}
                {formatDifficultyValue(courseDefaultDifficulty)}★)
              </label>
              {useCustomDifficulty && (
                <StarRating
                  value={difficultyOverride}
                  onChange={setDifficultyOverride}
                  size="sm"
                  showNumericValue
                />
              )}
            </div>

            {/* Collapsible SIGA Quick Text & Exact Minute Editor */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowManualTools((v) => !v)}
                className="w-full px-3 py-2 bg-zinc-50/70 dark:bg-zinc-950/40 flex items-center justify-between text-xs font-medium text-zinc-600 dark:text-zinc-300 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                  Colar texto rápido (SIGA) ou ajustar minutos manualmente
                </span>
                {showManualTools ? (
                  <ChevronUp className="w-4 h-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-zinc-400" />
                )}
              </button>

              {showManualTools && (
                <div className="p-3 space-y-3 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={quickText}
                      onChange={(e) => setQuickText(e.target.value)}
                      placeholder="Ex: TER 10-12, QUI 10-12, SEX 13-15 (Lab)"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                    />
                    <button
                      type="button"
                      disabled={parsedQuick.slots.length === 0}
                      onClick={handleApplyQuickText}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white disabled:opacity-40 cursor-pointer"
                    >
                      Aplicar
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-zinc-500">
                        Ajuste fino de horários:
                      </span>
                      <button
                        type="button"
                        onClick={handleAddManualSlot}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Adicionar linha
                      </button>
                    </div>
                    {slots.map((s) => (
                      <div key={s.id} className="grid grid-cols-12 gap-1.5 items-center">
                        <select
                          value={s.day}
                          onChange={(e) =>
                            handleUpdateSlot(s.id, { day: e.target.value as DayOfWeek })
                          }
                          className="col-span-3 px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                        >
                          {DAY_ORDER.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                        <input
                          type="time"
                          value={formatMinutes(s.startMinutes)}
                          onChange={(e) => {
                            const m = parseTimeToMinutes(e.target.value);
                            if (m !== null) handleUpdateSlot(s.id, { startMinutes: m });
                          }}
                          className="col-span-3 px-1.5 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                        />
                        <input
                          type="time"
                          value={formatMinutes(s.endMinutes)}
                          onChange={(e) => {
                            const m = parseTimeToMinutes(e.target.value);
                            if (m !== null) handleUpdateSlot(s.id, { endMinutes: m });
                          }}
                          className="col-span-3 px-1.5 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                        />
                        <select
                          value={s.type ?? 'Teórica'}
                          onChange={(e) =>
                            handleUpdateSlot(s.id, { type: e.target.value as SlotType })
                          }
                          className="col-span-2 px-1 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[11px]"
                        >
                          <option value="Teórica">Teór</option>
                          <option value="Prática">Prát</option>
                          <option value="Lab">Lab</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemoveSlot(s.id)}
                          className="col-span-1 p-1 text-zinc-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/40">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer"
            >
              {isNew ? 'Criar Turma' : 'Salvar Alterações'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
