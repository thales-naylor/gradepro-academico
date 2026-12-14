import React, { useEffect, useMemo, useState } from 'react';
import { Ban, Calendar, Check, Eraser, MousePointerClick, X } from 'lucide-react';
import type { BlockedSlot, DayOfWeek } from '../../types';
import {
  DAY_ORDER,
  DAY_SHORT_LABELS,
  formatMinutes,
  nextTermCode,
  uid,
} from '../../utils/semesterUtils';

interface BlockedSlotsModalProps {
  existingBlockedSlots: BlockedSlot[];
  currentSemesterLabel: string;
  scenarioTermCodes: string[];
  defaultShowSaturday: boolean;
  initialTermScope?: string[] | null; // null => all periods
  onSave: (newSlots: BlockedSlot[]) => void;
  onClose: () => void;
}

const START_HOUR = 7;
const END_HOUR = 22;
const BASE_STEP = 30; // Internal 30-min cell resolution

function makeCellKey(day: DayOfWeek, startMin: number): string {
  return `${day}:${startMin}`;
}

function cellsToIntervals(
  cells: Set<string>,
  days: DayOfWeek[]
): { day: DayOfWeek; startMinutes: number; endMinutes: number }[] {
  const result: { day: DayOfWeek; startMinutes: number; endMinutes: number }[] = [];
  for (const day of days) {
    const mins: number[] = [];
    for (let m = START_HOUR * 60; m < END_HOUR * 60; m += BASE_STEP) {
      if (cells.has(makeCellKey(day, m))) mins.push(m);
    }
    if (mins.length === 0) continue;

    let runStart = mins[0];
    let runEnd = mins[0] + BASE_STEP;
    for (let i = 1; i < mins.length; i++) {
      if (mins[i] === runEnd) {
        runEnd += BASE_STEP;
      } else {
        result.push({ day, startMinutes: runStart, endMinutes: runEnd });
        runStart = mins[i];
        runEnd = mins[i] + BASE_STEP;
      }
    }
    result.push({ day, startMinutes: runStart, endMinutes: runEnd });
  }
  return result;
}

export const BlockedSlotsModal: React.FC<BlockedSlotsModalProps> = ({
  existingBlockedSlots,
  currentSemesterLabel,
  scenarioTermCodes,
  defaultShowSaturday,
  initialTermScope = null,
  onSave,
  onClose,
}) => {
  const [stepMinutes, setStepMinutes] = useState<60 | 30>(60);
  const [includeSaturday, setIncludeSaturday] = useState(defaultShowSaturday);
  const [scopeMode, setScopeMode] = useState<'all' | 'specific'>(
    initialTermScope && initialTermScope.length > 0 ? 'specific' : 'all'
  );
  const [selectedTerms, setSelectedTerms] = useState<string[]>(() =>
    initialTermScope && initialTermScope.length > 0 ? [...initialTermScope] : []
  );
  const [label, setLabel] = useState('');

  // Selected 30-min cells
  const [selectedCells, setSelectedCells] = useState<Set<string>>(() => new Set());

  // Rectangle drag state
  const [dragState, setDragState] = useState<{
    mode: 'add' | 'remove';
    startDayIdx: number;
    startRowIdx: number;
    curDayIdx: number;
    curRowIdx: number;
  } | null>(null);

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

  // Build selectable list of upcoming terms (scenario terms + next 8 terms, deduplicated & ordered)
  const availableTerms = useMemo(() => {
    const set = new Set<string>();
    for (const t of scenarioTermCodes) {
      if (t) set.add(t);
    }
    let term = nextTermCode(currentSemesterLabel);
    for (let i = 0; i < 10; i++) {
      set.add(term);
      term = nextTermCode(term);
    }
    return Array.from(set).sort();
  }, [scenarioTermCodes, currentSemesterLabel]);

  // Reference map of already-existing blocked cells that apply to the currently selected scope
  const existingReferenceCells = useMemo(() => {
    const set = new Set<string>();
    for (const blk of existingBlockedSlots) {
      const overlapsScope =
        scopeMode === 'all'
          ? !blk.termCodes || blk.termCodes.length === 0
          : !blk.termCodes ||
            blk.termCodes.length === 0 ||
            blk.termCodes.some((t) => selectedTerms.includes(t));
      if (!overlapsScope) continue;
      for (let m = blk.startMinutes; m < blk.endMinutes; m += BASE_STEP) {
        if (m >= START_HOUR * 60 && m < END_HOUR * 60) {
          set.add(makeCellKey(blk.day, m));
        }
      }
    }
    return set;
  }, [existingBlockedSlots, scopeMode, selectedTerms]);

  const getCellsForVisualRow = (day: DayOfWeek, rowStartMin: number): string[] => {
    if (stepMinutes === 60) {
      return [makeCellKey(day, rowStartMin), makeCellKey(day, rowStartMin + 30)];
    }
    return [makeCellKey(day, rowStartMin)];
  };

  // Compute live preview set (base selectedCells + current drag rectangle)
  const effectiveCells = useMemo(() => {
    if (!dragState) return selectedCells;
    const next = new Set(selectedCells);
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
        for (const key of getCellsForVisualRow(day, startMin)) {
          if (dragState.mode === 'add') next.add(key);
          else next.delete(key);
        }
      }
    }
    return next;
  }, [selectedCells, dragState, days, rowStarts, stepMinutes]);

  // Commit drag on global pointerup/pointercancel & track finger drag via elementFromPoint
  useEffect(() => {
    if (!dragState) return;
    const handlePointerMove = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(
        '[data-paint-cell="blocked"]'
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
    const handlePointerUp = () => {
      setSelectedCells(effectiveCells);
      setDragState(null);
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [dragState, effectiveCells]);

  const handleCellPointerDown = (dayIdx: number, rowIdx: number, e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const day = days[dayIdx];
    const startMin = rowStarts[rowIdx];
    if (!day || startMin === undefined) return;
    const keys = getCellsForVisualRow(day, startMin);
    const alreadySelected = keys.every((k) => selectedCells.has(k));
    setDragState({
      mode: alreadySelected ? 'remove' : 'add',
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

  const applyPreset = (
    targetDays: DayOfWeek[],
    fromHour: number,
    toHour: number
  ) => {
    setSelectedCells((prev) => {
      const next = new Set(prev);
      const targetKeys: string[] = [];
      for (const d of targetDays) {
        for (let m = fromHour * 60; m < toHour * 60; m += BASE_STEP) {
          targetKeys.push(makeCellKey(d, m));
        }
      }
      const allActive = targetKeys.every((k) => next.has(k));
      for (const k of targetKeys) {
        if (allActive) next.delete(k);
        else next.add(k);
      }
      return next;
    });
  };

  const toggleTerm = (term: string) => {
    setSelectedTerms((prev) =>
      prev.includes(term) ? prev.filter((t) => t !== term) : [...prev, term].sort()
    );
  };

  const generatedIntervals = useMemo(
    () => cellsToIntervals(effectiveCells, DAY_ORDER),
    [effectiveCells]
  );

  const canSave =
    generatedIntervals.length > 0 &&
    (scopeMode === 'all' || selectedTerms.length > 0);

  const handleConfirmSave = () => {
    if (!canSave) return;
    const cleanLabel = label.trim();
    const termCodes = scopeMode === 'specific' ? [...selectedTerms] : undefined;
    const created: BlockedSlot[] = generatedIntervals.map((item) => ({
      id: uid('blk'),
      day: item.day,
      startMinutes: item.startMinutes,
      endMinutes: item.endMinutes,
      label: cleanLabel,
      ...(termCodes && termCodes.length > 0 ? { termCodes } : {}),
    }));
    onSave(created);
    onClose();
  };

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
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Ban className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                Horários Proibidos na Grade
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
                <MousePointerClick className="w-3 h-3 shrink-0" />
                Toque ou arraste sobre vários horários e dias (arrastar em bloco selecionado apaga).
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

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* Top Controls: Scope (All vs Multi-period) + Optional Label */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 p-3">
            {/* Period Scope */}
            <div className="md:col-span-7 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                  Em quais períodos aplicar?
                </span>
                <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden text-[11px]">
                  <button
                    type="button"
                    onClick={() => setScopeMode('all')}
                    className={`px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      scopeMode === 'all'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    Todos os períodos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScopeMode('specific');
                      if (selectedTerms.length === 0 && availableTerms[0]) {
                        setSelectedTerms([availableTerms[0]]);
                      }
                    }}
                    className={`px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      scopeMode === 'specific'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    Escolher períodos
                  </button>
                </div>
              </div>

              {scopeMode === 'all' ? (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Vale para <strong>todos os períodos futuros</strong> e para o Auto-Balanceador automaticamente.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {availableTerms.map((term) => {
                    const active = selectedTerms.includes(term);
                    return (
                      <button
                        key={term}
                        type="button"
                        onClick={() => toggleTerm(term)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-medium border transition-colors cursor-pointer ${
                          active
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-indigo-400'
                        }`}
                      >
                        {term}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Optional Label */}
            <div className="md:col-span-5 space-y-1.5">
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                Motivo <span className="font-normal text-zinc-400">(opcional)</span>
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Deixe vazio ou ex.: Estágio, Trabalho..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400"
              />
            </div>
          </div>

          {/* Quick Presets + Grid Settings */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-zinc-400 font-medium mr-0.5">Atalhos:</span>
              <button
                type="button"
                onClick={() => applyPreset(['SEG', 'TER', 'QUA', 'QUI', 'SEX'], 7, 12)}
                className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                Manhãs (7–12h)
              </button>
              <button
                type="button"
                onClick={() => applyPreset(['SEG', 'TER', 'QUA', 'QUI', 'SEX'], 13, 17)}
                className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                Tardes (13–17h)
              </button>
              <button
                type="button"
                onClick={() => applyPreset(['SEG', 'TER', 'QUA', 'QUI', 'SEX'], 18, 22)}
                className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                Noites (18–22h)
              </button>
              <button
                type="button"
                onClick={() => applyPreset(['SEX'], 7, 22)}
                className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                Sexta inteira
              </button>
              {selectedCells.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCells(new Set())}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 cursor-pointer"
                >
                  <Eraser className="w-3 h-3" />
                  Limpar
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

          {/* Interactive Paint-Drag Weekly Grid */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden touch-paint-grid">
            {/* Day Header */}
            <div
              className="grid border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60"
              style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` }}
            >
              <div className="py-1.5 text-[10px] font-mono text-zinc-400 text-center border-r border-zinc-200 dark:border-zinc-800">
                Hora
              </div>
              {days.map((day) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => applyPreset([day], START_HOUR, END_HOUR)}
                  title={`Clique para marcar/desmarcar ${DAY_SHORT_LABELS[day]} inteiro`}
                  className="py-1.5 text-xs font-semibold text-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 border-r last:border-r-0 border-zinc-200 dark:border-zinc-800 cursor-pointer"
                >
                  {DAY_SHORT_LABELS[day]}
                </button>
              ))}
            </div>

            {/* Rows */}
            <div className={stepMinutes === 30 ? 'max-h-[380px] overflow-y-auto' : ''}>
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
                    style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` }}
                  >
                    {/* Time label */}
                    <button
                      type="button"
                      onClick={() =>
                        applyPreset(days, startMin / 60, (startMin + stepMinutes) / 60)
                      }
                      title="Clique na hora para marcar a linha inteira"
                      className="px-1 text-[10px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums text-center border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/30 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer flex items-center justify-center"
                    >
                      {formatMinutes(startMin)}
                    </button>

                    {/* Day cells */}
                    {days.map((day, dayIdx) => {
                      const keys = getCellsForVisualRow(day, startMin);
                      const isSelected = keys.some((k) => effectiveCells.has(k));
                      const isExisting = keys.some((k) => existingReferenceCells.has(k));

                      return (
                        <div
                          key={day}
                          data-paint-cell="blocked"
                          data-day-idx={dayIdx}
                          data-row-idx={rowIdx}
                          onPointerDown={(e) => handleCellPointerDown(dayIdx, rowIdx, e)}
                          onPointerEnter={() => handleCellPointerEnter(dayIdx, rowIdx)}
                          className={`border-r last:border-r-0 border-zinc-200/70 dark:border-zinc-800/70 cursor-crosshair transition-colors flex items-center justify-center ${
                            stepMinutes === 60 ? 'h-8 sm:h-6' : 'h-6 sm:h-4.5'
                          } ${
                            isSelected
                              ? 'bg-rose-500/80 dark:bg-rose-500/75 text-white'
                              : isExisting
                                ? 'hatch-blocked bg-zinc-100/80 dark:bg-zinc-800/60 hover:bg-rose-500/20'
                                : 'bg-white dark:bg-zinc-900 hover:bg-rose-500/15'
                          }`}
                        >
                          {isSelected ? (
                            <span className="text-[9px] font-semibold tracking-tight opacity-90">
                              ×
                            </span>
                          ) : isExisting ? (
                            <span className="text-[8px] font-mono text-zinc-400 dark:text-zinc-500">
                              já bloq.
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

          {/* Live Interval Preview */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 px-3 py-2 text-[11px]">
            {generatedIntervals.length === 0 ? (
              <span className="text-zinc-400">
                Clique ou arraste na grade acima para selecionar os horários proibidos.
              </span>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                  {generatedIntervals.length} bloco(s) a criar:
                </span>
                {generatedIntervals.map((it, idx) => (
                  <span
                    key={`${it.day}-${it.startMinutes}-${idx}`}
                    className="px-2 py-0.5 rounded-md font-mono text-[10px] bg-rose-500/12 border border-rose-500/30 text-rose-700 dark:text-rose-300"
                  >
                    {it.day} {formatMinutes(it.startMinutes)}–{formatMinutes(it.endMinutes)}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 pb-safe border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/40 shrink-0">
          <span className="hidden sm:inline text-[11px] text-zinc-500 dark:text-zinc-400">
            Dica: clique no cabeçalho do dia ou da hora para marcar a coluna/linha inteira.
          </span>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 sm:py-1.5 rounded-xl sm:rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 sm:border-0 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canSave}
              onClick={handleConfirmSave}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white shadow-xs cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Salvar {generatedIntervals.length > 0 ? `(${generatedIntervals.length})` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
