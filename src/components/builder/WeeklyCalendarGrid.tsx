import React, { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { BlockedSlot, ClassOffer, Course, DayOfWeek, TimeSlot } from '../../types';
import { getCourseColor } from '../../utils/colorUtils';
import { detectScheduleConflicts, slotsOverlap } from '../../utils/scheduleSolver';
import { DAY_SHORT_LABELS, formatMinutes } from '../../utils/semesterUtils';

interface WeeklyCalendarGridProps {
  selectedOffers: { courseCode: string; offer: ClassOffer }[];
  blockedSlots: BlockedSlot[];
  coursesMap: Map<string, Course>;
  showSaturday: boolean;
  isPreview?: boolean;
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
}) => {
  const days: DayOfWeek[] = showSaturday
    ? ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
    : ['SEG', 'TER', 'QUA', 'QUI', 'SEX'];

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

  return (
    <div className="space-y-2.5">
      {/* Conflict Banner */}
      {conflictInfo.conflicts.length > 0 && (
        <div className="rounded-xl border border-rose-500/45 bg-rose-500/10 p-3 space-y-1">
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

      {/* Calendar Container */}
      <div
        className={`rounded-xl border overflow-hidden bg-white dark:bg-zinc-900/70 ${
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
