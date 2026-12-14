import React, { useMemo, useState } from 'react';
import { AlertTriangle, Ban, CalendarDays, LayoutGrid } from 'lucide-react';
import type { BlockedSlot, ClassOffer, Course, DayOfWeek, TimeSlot } from '../../types';
import { getCourseColor } from '../../utils/colorUtils';
import { detectScheduleConflicts, slotsOverlap } from '../../utils/scheduleSolver';
import { DAY_LABELS, DAY_SHORT_LABELS, formatMinutes } from '../../utils/semesterUtils';

interface WeeklyCalendarGridProps {
  selectedOffers: { courseCode: string; offer: ClassOffer }[];
  blockedSlots: BlockedSlot[];
  coursesMap: Map<string, Course>;
  showSaturday: boolean;
  isPreview?: boolean;
  onInspectCourse?: (courseCode: string) => void;
}

const START_HOUR = 7;
const END_HOUR = 22;
const TOTAL_MINUTES = (END_HOUR - START_HOUR) * 60; // 900 min
const PX_PER_MINUTE = 0.72; // 648px total height
const GRID_HEIGHT = TOTAL_MINUTES * PX_PER_MINUTE;

interface PositionedBlock {
  key: string;
  courseCode: string;
  courseName: string;
  offerName: string;
  professor?: string;
  slot: TimeSlot;
  colorIndex: number;
  isConflicting: boolean;
  colIndex: number;
  colTotal: number;
}

/**
 * Computes side-by-side column indices for overlapping blocks on the same day
 * so that collisions are visually obvious rather than hidden underneath each other.
 */
function layoutDayBlocks(items: Omit<PositionedBlock, 'colIndex' | 'colTotal'>[]): PositionedBlock[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort(
    (a, b) => a.slot.startMinutes - b.slot.startMinutes || a.slot.endMinutes - b.slot.endMinutes
  );

  // Build connected overlap clusters
  const clusters: (typeof sorted)[] = [];
  let curCluster: typeof sorted = [];
  let clusterEnd = -1;

  for (const item of sorted) {
    if (curCluster.length === 0 || item.slot.startMinutes < clusterEnd) {
      curCluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.slot.endMinutes);
    } else {
      clusters.push(curCluster);
      curCluster = [item];
      clusterEnd = item.slot.endMinutes;
    }
  }
  if (curCluster.length > 0) clusters.push(curCluster);

  const result: PositionedBlock[] = [];
  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const assignedCols: number[] = [];

    for (const item of cluster) {
      let col = colEnds.findIndex((end) => end <= item.slot.startMinutes);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.slot.endMinutes);
      } else {
        colEnds[col] = item.slot.endMinutes;
      }
      assignedCols.push(col);
    }

    const colTotal = colEnds.length;
    cluster.forEach((item, idx) => {
      result.push({
        ...item,
        colIndex: assignedCols[idx],
        colTotal,
      });
    });
  }

  return result;
}

export const WeeklyCalendarGrid: React.FC<WeeklyCalendarGridProps> = ({
  selectedOffers,
  blockedSlots,
  coursesMap,
  showSaturday,
  isPreview = false,
  onInspectCourse,
}) => {
  const days: DayOfWeek[] = showSaturday
    ? ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
    : ['SEG', 'TER', 'QUA', 'QUI', 'SEX'];

  const [mobileViewMode, setMobileViewMode] = useState<'day' | 'week'>('day');
  const [selectedMobileDay, setSelectedMobileDay] = useState<DayOfWeek>('SEG');
  const [inspectedBlockKey, setInspectedBlockKey] = useState<string | null>(null);

  const conflictInfo = useMemo(
    () => detectScheduleConflicts(selectedOffers, blockedSlots),
    [selectedOffers, blockedSlots]
  );

  const courseIndexMap = useMemo(() => {
    const m = new Map<string, number>();
    selectedOffers.forEach((item, idx) => {
      if (!m.has(item.courseCode)) m.set(item.courseCode, idx);
    });
    return m;
  }, [selectedOffers]);

  const blocksByDay = useMemo(() => {
    const map = new Map<DayOfWeek, PositionedBlock[]>();
    for (const d of days) {
      const raw: Omit<PositionedBlock, 'colIndex' | 'colTotal'>[] = [];
      for (const { courseCode, offer } of selectedOffers) {
        const courseName = coursesMap.get(courseCode)?.name ?? courseCode;
        const colorIndex = courseIndexMap.get(courseCode) ?? 0;
        for (const slot of offer.slots) {
          if (slot.day !== d) continue;
          const overlapsBlocked = blockedSlots.some((b) => slotsOverlap(slot, b));
          const isConflicting =
            conflictInfo.conflictingSlotIds.has(slot.id) || overlapsBlocked;
          raw.push({
            key: `${courseCode}-${offer.id}-${slot.id}`,
            courseCode,
            courseName,
            offerName: offer.name,
            professor: offer.professor,
            slot,
            colorIndex,
            isConflicting,
          });
        }
      }
      map.set(d, layoutDayBlocks(raw));
    }
    return map;
  }, [days, selectedOffers, coursesMap, courseIndexMap, blockedSlots, conflictInfo]);

  const hours = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);

  // Mobile helpers: active day + compact hour range for 5-day mobile weekly grid
  const activeMobileDay: DayOfWeek = days.includes(selectedMobileDay) ? selectedMobileDay : days[0];

  const mobileWeekBounds = useMemo(() => {
    let minH = 8;
    let maxH = 18;
    for (const day of days) {
      for (const b of blocksByDay.get(day) ?? []) {
        minH = Math.min(minH, Math.floor(b.slot.startMinutes / 60));
        maxH = Math.max(maxH, Math.ceil(b.slot.endMinutes / 60));
      }
      for (const blk of blockedSlots) {
        if (blk.day !== day) continue;
        minH = Math.min(minH, Math.floor(blk.startMinutes / 60));
        maxH = Math.max(maxH, Math.ceil(blk.endMinutes / 60));
      }
    }
    minH = Math.max(START_HOUR, minH);
    maxH = Math.min(END_HOUR, Math.max(minH + 6, maxH));
    return {
      minH,
      maxH,
      hours: Array.from({ length: maxH - minH }, (_, i) => minH + i),
      rowH: 36,
    };
  }, [days, blocksByDay, blockedSlots]);

  const inspectedBlock = useMemo(() => {
    if (!inspectedBlockKey) return null;
    for (const day of days) {
      const found = (blocksByDay.get(day) ?? []).find((b) => b.key === inspectedBlockKey);
      if (found) return { day, block: found };
    }
    return null;
  }, [inspectedBlockKey, days, blocksByDay]);

  const activeDayItems = useMemo(() => {
    const classItems = (blocksByDay.get(activeMobileDay) ?? []).map((b) => ({
      kind: 'class' as const,
      startMinutes: b.slot.startMinutes,
      endMinutes: b.slot.endMinutes,
      block: b,
    }));
    const blockItems = blockedSlots
      .filter((b) => b.day === activeMobileDay)
      .map((blk) => ({
        kind: 'blocked' as const,
        startMinutes: blk.startMinutes,
        endMinutes: blk.endMinutes,
        blk,
      }));
    return [...classItems, ...blockItems].sort(
      (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes
    );
  }, [activeMobileDay, blocksByDay, blockedSlots]);

  return (
    <div className="space-y-2.5">
      {/* Conflict Banner */}
      {conflictInfo.conflicts.length > 0 && (
        <div className="rounded-xl border border-rose-500/45 bg-rose-500/10 p-2.5 sm:p-3 space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {conflictInfo.conflicts.length} choque(s) de horário detectado(s)
          </div>
          <ul className="text-[11px] text-rose-700 dark:text-rose-300 space-y-0.5 pl-6">
            {conflictInfo.conflicts.map((c, idx) => (
              <li key={idx}>
                {c.day} {formatMinutes(c.overlapStart)}–{formatMinutes(c.overlapEnd)}:{' '}
                <strong>{c.courseCodeA}</strong> ({c.offerNameA}) colide com{' '}
                {c.type === 'course_vs_course' ? (
                  <>
                    <strong>{c.courseCodeB}</strong> ({c.offerNameB})
                  </>
                ) : (
                  <>
                    {c.blockedLabel && c.blockedLabel.trim()
                      ? `bloqueio "${c.blockedLabel.trim()}"`
                      : 'horário proibido'}
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ===================================================================
          MOBILE VIEW (< sm): Day-by-Day Cards OR Compact 5-Day Weekly Grid
          =================================================================== */}
      <div className="sm:hidden space-y-2.5">
        {mobileViewMode === 'day' ? (
          <>
            {/* Day Selector Pills */}
            <div
              className="grid gap-1"
              style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
            >
              {days.map((d) => {
                const count = (blocksByDay.get(d) ?? []).length;
                const hasConflict = (blocksByDay.get(d) ?? []).some((b) => b.isConflicting);
                const isSelected = d === activeMobileDay;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedMobileDay(d)}
                    className={`py-2 px-1 rounded-xl border text-center transition-all cursor-pointer ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs'
                        : hasConflict
                          ? 'border-rose-500/45 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-none">{DAY_SHORT_LABELS[d]}</div>
                    <div
                      className={`mt-1 text-[10px] font-medium leading-none ${
                        isSelected
                          ? 'text-indigo-100'
                          : hasConflict
                            ? 'text-rose-600 dark:text-rose-400'
                            : count > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-zinc-400'
                      }`}
                    >
                      {hasConflict ? '⚠' : count > 0 ? `${count}` : 'Livre'}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Day Title + Toggle to Full Week */}
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                {DAY_LABELS[activeMobileDay]} · {(blocksByDay.get(activeMobileDay) ?? []).length} aula(s)
              </span>
              <button
                type="button"
                onClick={() => setMobileViewMode('week')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Ver semana
              </button>
            </div>

            {/* Day Timeline Cards */}
            {activeDayItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 py-8 px-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Nenhuma aula nem bloqueio em <strong>{DAY_LABELS[activeMobileDay]}</strong>.
              </div>
            ) : (
              <div className="space-y-2">
                {activeDayItems.map((item) => {
                  if (item.kind === 'blocked') {
                    const hasCollision = conflictInfo.conflictingBlockedIds.has(item.blk.id);
                    return (
                      <div key={`blk-${item.blk.id}`} className="flex gap-2.5 items-stretch">
                        <div className="w-11 shrink-0 text-right font-mono text-[11px] leading-tight pt-1 text-rose-500 dark:text-rose-400 tabular-nums">
                          <div>{formatMinutes(item.blk.startMinutes)}</div>
                          <div className="text-[10px] opacity-70">{formatMinutes(item.blk.endMinutes)}</div>
                        </div>
                        <div
                          className={`flex-1 rounded-xl border border-dashed px-3 py-2.5 ${
                            hasCollision
                              ? 'border-rose-500 bg-rose-500/15 text-rose-800 dark:text-rose-200'
                              : 'border-rose-500/40 bg-rose-500/8 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          <div className="text-xs font-semibold flex items-center gap-1.5">
                            <Ban className="w-3.5 h-3.5 shrink-0" />
                            {item.blk.label?.trim()
                              ? `Horário Proibido · ${item.blk.label.trim()}`
                              : 'Horário Proibido'}
                          </div>
                        </div>
                      </div>
                    );
                  }

                  const b = item.block;
                  const theme = getCourseColor(b.courseCode, b.colorIndex);
                  return (
                    <div key={b.key} className="flex gap-2.5 items-stretch">
                      <div className="w-11 shrink-0 text-right font-mono text-[11px] leading-tight pt-1 text-zinc-500 dark:text-zinc-400 tabular-nums">
                        <div>{formatMinutes(b.slot.startMinutes)}</div>
                        <div className="text-[10px] opacity-70">{formatMinutes(b.slot.endMinutes)}</div>
                      </div>
                      <div
                        data-color-idx={b.colorIndex % 8}
                        data-conflict={b.isConflicting ? 'true' : 'false'}
                        className={`gp-cal-block flex-1 rounded-xl border border-l-4 px-3 py-2.5 ${
                          b.isConflicting
                            ? 'bg-rose-500/18 border-rose-500 text-rose-950 dark:text-rose-100'
                            : `${theme.bg} ${theme.border} ${theme.text}`
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold">
                            {b.courseCode} · {b.offerName}
                          </span>
                          <div className="flex items-center gap-1">
                            {b.slot.type && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10 font-medium">
                                {b.slot.type}
                              </span>
                            )}
                            {b.isConflicting && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white">
                                CHOQUE
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="mt-1 text-xs font-semibold leading-snug">{b.courseName}</div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] opacity-80">
                          <span className="truncate">{b.professor || 'Sem professor cadastrado'}</span>
                          {onInspectCourse && (
                            <button
                              type="button"
                              onClick={() => onInspectCourse(b.courseCode)}
                              className="text-[11px] font-semibold underline shrink-0 cursor-pointer"
                            >
                              Trocar
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          /* COMPACT FULL-WEEK GRID (fits 5 days cleanly inside 360px–430px without horizontal scroll!) */
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                Semana Completa (toque numa aula p/ detalhes)
              </span>
              <button
                type="button"
                onClick={() => setMobileViewMode('day')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 cursor-pointer shrink-0"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                Por Dia
              </button>
            </div>

            <div
              className={`rounded-xl border overflow-hidden bg-white dark:bg-zinc-900/75 ${
                isPreview
                  ? 'border-indigo-500/60 ring-2 ring-indigo-500/20'
                  : 'border-zinc-200 dark:border-zinc-800'
              }`}
            >
              {/* Compact Day Headers */}
              <div
                className="grid border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
                style={{ gridTemplateColumns: `28px repeat(${days.length}, minmax(0, 1fr))` }}
              >
                <div className="py-1.5 text-[9px] font-mono text-zinc-400 text-center" />
                {days.map((d) => {
                  const hasConflict = (blocksByDay.get(d) ?? []).some((b) => b.isConflicting);
                  return (
                    <div
                      key={d}
                      className={`py-1.5 text-[10px] font-bold text-center border-l border-zinc-200/80 dark:border-zinc-800 ${
                        hasConflict
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-zinc-700 dark:text-zinc-200'
                      }`}
                    >
                      {DAY_SHORT_LABELS[d]}
                      {hasConflict ? ' ⚠' : ''}
                    </div>
                  );
                })}
              </div>

              {/* Compact Grid Body */}
              <div
                className="grid relative"
                style={{
                  gridTemplateColumns: `28px repeat(${days.length}, minmax(0, 1fr))`,
                  height: `${mobileWeekBounds.hours.length * mobileWeekBounds.rowH}px`,
                }}
              >
                {/* Compact Hour Axis */}
                <div className="relative bg-zinc-50/50 dark:bg-zinc-950/30">
                  {mobileWeekBounds.hours.map((h, idx) => (
                    <div
                      key={h}
                      style={{ top: `${idx * mobileWeekBounds.rowH}px` }}
                      className="absolute inset-x-0 text-right pr-1 pt-0.5 text-[9px] font-mono text-zinc-400 tabular-nums"
                    >
                      {String(h).padStart(2, '0')}h
                    </div>
                  ))}
                </div>

                {/* Compact Day Columns */}
                {days.map((day) => {
                  const dayBlocks = blocksByDay.get(day) ?? [];
                  const dayBlocked = blockedSlots.filter((b) => b.day === day);
                  const minMin = mobileWeekBounds.minH * 60;
                  const maxMin = mobileWeekBounds.maxH * 60;
                  const pxPerMin = mobileWeekBounds.rowH / 60;

                  return (
                    <div
                      key={day}
                      className="relative border-l border-zinc-200/70 dark:border-zinc-800/80"
                    >
                      {mobileWeekBounds.hours.map((h, idx) => (
                        <div
                          key={h}
                          style={{ top: `${idx * mobileWeekBounds.rowH}px` }}
                          className="absolute inset-x-0 border-t border-zinc-100 dark:border-zinc-800/60 pointer-events-none"
                        />
                      ))}

                      {dayBlocked.map((blk) => {
                        const cs = Math.max(minMin, blk.startMinutes);
                        const ce = Math.min(maxMin, blk.endMinutes);
                        if (ce <= cs) return null;
                        const top = (cs - minMin) * pxPerMin + 1;
                        const height = Math.max(16, (ce - cs) * pxPerMin - 2);
                        return (
                          <div
                            key={blk.id}
                            style={{ top: `${top}px`, height: `${height}px` }}
                            className="absolute inset-x-0.5 rounded-md border border-dashed border-rose-500/45 hatch-blocked flex items-center justify-center px-0.5 overflow-hidden pointer-events-none"
                          >
                            <span className="text-[8px] font-semibold text-rose-600 dark:text-rose-300 truncate">
                              {blk.label?.trim() || 'Bloq.'}
                            </span>
                          </div>
                        );
                      })}

                      {dayBlocks.map((block) => {
                        const cs = Math.max(minMin, block.slot.startMinutes);
                        const ce = Math.min(maxMin, block.slot.endMinutes);
                        if (ce <= cs) return null;
                        const top = (cs - minMin) * pxPerMin + 1;
                        const height = Math.max(20, (ce - cs) * pxPerMin - 2);
                        const widthPct = 100 / block.colTotal;
                        const leftPct = block.colIndex * widthPct;
                        const theme = getCourseColor(block.courseCode, block.colorIndex);
                        const isSelected = inspectedBlockKey === block.key;

                        return (
                          <button
                            key={block.key}
                            type="button"
                            onClick={() =>
                              setInspectedBlockKey((prev) => (prev === block.key ? null : block.key))
                            }
                            data-color-idx={block.colorIndex % 8}
                            data-conflict={block.isConflicting ? 'true' : 'false'}
                            style={{
                              top: `${top}px`,
                              height: `${height}px`,
                              left: `calc(${leftPct}% + 1.5px)`,
                              width: `calc(${widthPct}% - 3px)`,
                            }}
                            className={`gp-cal-block absolute rounded-md border border-l-2 px-1 py-0.5 text-left overflow-hidden z-20 cursor-pointer transition-all flex flex-col justify-center ${
                              block.isConflicting
                                ? 'bg-rose-500/25 border-rose-500 text-rose-950 dark:text-rose-100'
                                : `${theme.bg} ${theme.border} ${theme.text}`
                            } ${isSelected ? 'ring-2 ring-indigo-500 dark:ring-white z-30' : ''}`}
                          >
                            <div className="font-mono text-[9px] font-bold leading-tight truncate">
                              {block.courseCode}
                            </div>
                            {height >= 30 && (
                              <div className="text-[8px] opacity-85 leading-tight truncate">
                                {block.isConflicting ? '⚠' : block.offerName}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Tap-to-inspect detail card for Compact Weekly view */}
            {inspectedBlock && (
              <div className="rounded-xl border border-indigo-500/50 bg-indigo-500/8 dark:bg-indigo-500/15 px-3 py-2.5 flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                      {inspectedBlock.block.courseCode} · {inspectedBlock.block.offerName}
                    </span>
                    <span className="text-zinc-500 dark:text-zinc-400 font-mono">
                      {DAY_SHORT_LABELS[inspectedBlock.day]}{' '}
                      {formatMinutes(inspectedBlock.block.slot.startMinutes)}–
                      {formatMinutes(inspectedBlock.block.slot.endMinutes)}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate mt-0.5">
                    {inspectedBlock.block.courseName}
                    {inspectedBlock.block.professor ? ` · ${inspectedBlock.block.professor}` : ''}
                  </div>
                </div>
                {onInspectCourse && (
                  <button
                    type="button"
                    onClick={() => onInspectCourse(inspectedBlock.block.courseCode)}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                  >
                    Trocar
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ===================================================================
          DESKTOP / TABLET VIEW (sm+): Full Rich Weekly Calendar Grid
          =================================================================== */}
      <div
        className={`hidden sm:block rounded-xl border overflow-hidden bg-white dark:bg-zinc-900/70 ${
          isPreview
            ? 'border-indigo-500/60 ring-2 ring-indigo-500/20'
            : 'border-zinc-200 dark:border-zinc-800'
        }`}
      >
        {/* Day Headers */}
        <div className="grid border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
          style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(120px, 1fr))` }}
        >
          <div className="p-2 text-[11px] font-mono text-zinc-400 text-center border-r border-zinc-200 dark:border-zinc-800">
            Hora
          </div>
          {days.map((d) => (
            <div
              key={d}
              className="p-2 text-xs font-semibold text-center text-zinc-700 dark:text-zinc-200 border-r last:border-r-0 border-zinc-200 dark:border-zinc-800"
            >
              {DAY_SHORT_LABELS[d]}
            </div>
          ))}
        </div>

        {/* Scrollable Grid Body */}
        <div className="overflow-x-auto">
          <div
            className="grid relative min-w-[660px]"
            style={{
              gridTemplateColumns: `56px repeat(${days.length}, minmax(120px, 1fr))`,
              height: `${GRID_HEIGHT}px`,
            }}
          >
            {/* Time Axis */}
            <div className="relative border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/30">
              {hours.map((h) => {
                const top = (h - START_HOUR) * 60 * PX_PER_MINUTE;
                return (
                  <div
                    key={h}
                    className="absolute left-0 right-0 flex justify-center -translate-y-2 text-[10px] font-mono text-zinc-400 tabular-nums"
                    style={{ top: `${top}px` }}
                  >
                    {h < END_HOUR ? `${String(h).padStart(2, '0')}:00` : ''}
                  </div>
                );
              })}
            </div>

            {/* Day Columns */}
            {days.map((day) => {
              const dayBlocks = blocksByDay.get(day) ?? [];
              const dayBlocked = blockedSlots.filter((b) => b.day === day);

              return (
                <div
                  key={day}
                  className="relative border-r last:border-r-0 border-zinc-200 dark:border-zinc-800"
                >
                  {/* Hour Horizontal Lines */}
                  {hours.map((h) => {
                    const top = (h - START_HOUR) * 60 * PX_PER_MINUTE;
                    return (
                      <div
                        key={h}
                        className="absolute left-0 right-0 border-t border-zinc-100 dark:border-zinc-800/70 pointer-events-none"
                        style={{ top: `${top}px` }}
                      />
                    );
                  })}

                  {/* Blocked Personal Slots */}
                  {dayBlocked.map((blk) => {
                    const clampedStart = Math.max(START_HOUR * 60, blk.startMinutes);
                    const clampedEnd = Math.min(END_HOUR * 60, blk.endMinutes);
                    if (clampedEnd <= clampedStart) return null;
                    const top = (clampedStart - START_HOUR * 60) * PX_PER_MINUTE;
                    const height = Math.max(20, (clampedEnd - clampedStart) * PX_PER_MINUTE);
                    const hasCollision = conflictInfo.conflictingBlockedIds.has(blk.id);

                    return (
                      <div
                        key={blk.id}
                        style={{ top: `${top}px`, height: `${height}px` }}
                        className={`absolute inset-x-1 rounded-lg border px-2 py-1 z-10 pointer-events-none ${
                          hasCollision
                            ? 'hatch-conflict border-rose-500/70 text-rose-700 dark:text-rose-300'
                            : 'hatch-blocked border-zinc-300/70 dark:border-zinc-700/80 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        <div className="text-[10px] font-semibold truncate">
                          {blk.label && blk.label.trim() ? `Bloqueado: ${blk.label.trim()}` : 'Bloqueado'}
                        </div>
                        <div className="text-[9px] font-mono opacity-80">
                          {formatMinutes(blk.startMinutes)}–{formatMinutes(blk.endMinutes)}
                        </div>
                      </div>
                    );
                  })}

                  {/* Class Blocks */}
                  {dayBlocks.map((block) => {
                    const clampedStart = Math.max(START_HOUR * 60, block.slot.startMinutes);
                    const clampedEnd = Math.min(END_HOUR * 60, block.slot.endMinutes);
                    if (clampedEnd <= clampedStart) return null;

                    const top = (clampedStart - START_HOUR * 60) * PX_PER_MINUTE + 1;
                    const height = Math.max(24, (clampedEnd - clampedStart) * PX_PER_MINUTE - 2);
                    const widthPct = 100 / block.colTotal;
                    const leftPct = block.colIndex * widthPct;
                    const theme = getCourseColor(block.courseCode, block.colorIndex);

                    return (
                      <div
                        key={block.key}
                        data-color-idx={block.colorIndex % 8}
                        data-conflict={block.isConflicting ? 'true' : 'false'}
                        title={`${block.courseCode} — ${block.courseName} (${block.offerName}) · ${formatMinutes(
                          block.slot.startMinutes
                        )}–${formatMinutes(block.slot.endMinutes)}`}
                        style={{
                          top: `${top}px`,
                          height: `${height}px`,
                          left: `calc(${leftPct}% + 3px)`,
                          width: `calc(${widthPct}% - 6px)`,
                        }}
                        className={`gp-cal-block absolute rounded-lg border px-2 py-1 overflow-hidden z-20 transition-all ${
                          block.isConflicting
                            ? 'bg-rose-500/20 border-rose-500 text-rose-950 dark:text-rose-100 ring-1 ring-rose-500/50'
                            : `${theme.bg} ${theme.border} ${theme.text}`
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[11px] font-bold leading-tight truncate">
                            {block.courseCode}
                          </span>
                          {block.isConflicting && (
                            <span className="text-[9px] font-bold px-1 rounded bg-rose-600 text-white shrink-0">
                              CHOQUE
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-medium leading-tight truncate opacity-90">
                          {block.courseName}
                        </div>
                        {height >= 42 && (
                          <div className="mt-0.5 text-[9px] font-mono opacity-80 truncate">
                            {formatMinutes(block.slot.startMinutes)}–
                            {formatMinutes(block.slot.endMinutes)} · {block.offerName}
                            {block.slot.type ? ` · ${block.slot.type}` : ''}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
