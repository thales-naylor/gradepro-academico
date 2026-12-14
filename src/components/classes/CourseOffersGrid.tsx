import React, { useMemo } from 'react';
import { CalendarDays } from 'lucide-react';
import type { ClassOffer, DayOfWeek, TimeSlot } from '../../types';
import { getCourseColor } from '../../utils/colorUtils';
import { DAY_SHORT_LABELS, formatMinutes } from '../../utils/semesterUtils';

interface CourseOffersGridProps {
  offers: ClassOffer[];
  showSaturday: boolean;
  hoveredOfferId: string | null;
  onHoverOffer: (offerId: string | null) => void;
  onSelectOffer: (offer: ClassOffer) => void;
}

const START_HOUR = 7;
const END_HOUR = 22;
const PX_PER_MINUTE = 0.56; // Compact & crisp (~504px tall)
const TOTAL_MINUTES = (END_HOUR - START_HOUR) * 60;
const GRID_HEIGHT = TOTAL_MINUTES * PX_PER_MINUTE;

interface PositionedOfferSlot {
  key: string;
  offer: ClassOffer;
  slot: TimeSlot;
  colorIndex: number;
  colIndex: number;
  colTotal: number;
}

/**
 * Splits overlapping time slots (e.g. multiple classes sharing the same theoretical lecture)
 * into clean side-by-side equal-width columns within the day cell.
 */
function layoutOverlappingSlots(
  items: Omit<PositionedOfferSlot, 'colIndex' | 'colTotal'>[]
): PositionedOfferSlot[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort(
    (a, b) =>
      a.slot.startMinutes - b.slot.startMinutes ||
      a.slot.endMinutes - b.slot.endMinutes ||
      a.offer.name.localeCompare(b.offer.name)
  );

  const clusters: (typeof sorted)[] = [];
  let cur: typeof sorted = [];
  let clusterEnd = -1;

  for (const item of sorted) {
    if (cur.length === 0 || item.slot.startMinutes < clusterEnd) {
      cur.push(item);
      clusterEnd = Math.max(clusterEnd, item.slot.endMinutes);
    } else {
      clusters.push(cur);
      cur = [item];
      clusterEnd = item.slot.endMinutes;
    }
  }
  if (cur.length > 0) clusters.push(cur);

  const result: PositionedOfferSlot[] = [];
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

export const CourseOffersGrid: React.FC<CourseOffersGridProps> = ({
  offers,
  showSaturday,
  hoveredOfferId,
  onHoverOffer,
  onSelectOffer,
}) => {
  const hasSaturdaySlot = useMemo(
    () => offers.some((o) => o.slots.some((s) => s.day === 'SAB')),
    [offers]
  );

  const days: DayOfWeek[] =
    showSaturday || hasSaturdaySlot
      ? ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
      : ['SEG', 'TER', 'QUA', 'QUI', 'SEX'];

  // Trim vertical range gently when all offers lie inside e.g. 08h–18h, while staying >= 07h–20h
  const { startHour, endHour } = useMemo(() => {
    let minH = 8;
    let maxH = 19;
    for (const o of offers) {
      for (const s of o.slots) {
        minH = Math.min(minH, Math.floor(s.startMinutes / 60));
        maxH = Math.max(maxH, Math.ceil(s.endMinutes / 60));
      }
    }
    return {
      startHour: Math.max(START_HOUR, Math.min(minH, 8)),
      endHour: Math.min(END_HOUR, Math.max(maxH, 19)),
    };
  }, [offers]);

  const heightPx = (endHour - startHour) * 60 * PX_PER_MINUTE;
  const hours = Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i);

  const slotsByDay = useMemo(() => {
    const map = new Map<DayOfWeek, PositionedOfferSlot[]>();
    for (const day of days) {
      const raw: Omit<PositionedOfferSlot, 'colIndex' | 'colTotal'>[] = [];
      offers.forEach((offer, offerIdx) => {
        for (const slot of offer.slots) {
          if (slot.day !== day) continue;
          raw.push({
            key: `${offer.id}-${slot.id}`,
            offer,
            slot,
            colorIndex: offerIdx,
          });
        }
      });
      map.set(day, layoutOverlappingSlots(raw));
    }
    return map;
  }, [days, offers]);

  if (offers.length === 0) return null;

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
      {/* Header + Interactive Offer Legend */}
      <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
          <CalendarDays className="w-4 h-4 text-indigo-500" />
          Mapa Semanal de Todas as Turmas
          <span className="text-[11px] font-normal text-zinc-500 dark:text-zinc-400 hidden sm:inline">
            (horários compartilhados dividem a célula · passe o mouse para destacar)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {offers.map((offer, idx) => {
            const theme = getCourseColor(offer.id, idx);
            const isHighlighted = hoveredOfferId === offer.id;
            const isDimmed = hoveredOfferId !== null && hoveredOfferId !== offer.id;

            return (
              <button
                key={offer.id}
                type="button"
                onMouseEnter={() => onHoverOffer(offer.id)}
                onMouseLeave={() => onHoverOffer(null)}
                onClick={() => onSelectOffer(offer)}
                title={`Clique para editar ${offer.name}${offer.professor ? ` (${offer.professor})` : ''}`}
                className={`gp-cal-block inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium transition-all cursor-pointer ${
                  theme.bg
                } ${theme.border} ${theme.text} ${
                  isHighlighted
                    ? 'ring-2 ring-indigo-500 scale-[1.02]'
                    : isDimmed
                      ? 'opacity-40'
                      : !offer.active
                        ? 'opacity-55 border-dashed'
                        : ''
                }`}
                data-color-idx={idx % 8}
                data-conflict="false"
              >
                <span className="font-mono font-bold">{offer.name}</span>
                {offer.professor && (
                  <span className="opacity-80 truncate max-w-[90px]">{offer.professor}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Day Headers */}
      <div className="overflow-x-auto">
        <div className="min-w-[600px]">
          <div
            className="grid border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/30"
            style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(105px, 1fr))` }}
          >
            <div className="py-1.5 text-[10px] font-mono text-zinc-400 text-center border-r border-zinc-200 dark:border-zinc-800">
              Hora
            </div>
            {days.map((d) => (
              <div
                key={d}
                className="py-1.5 text-xs font-semibold text-center text-zinc-700 dark:text-zinc-200 border-r last:border-r-0 border-zinc-200 dark:border-zinc-800"
              >
                {DAY_SHORT_LABELS[d]}
              </div>
            ))}
          </div>

          {/* Body */}
          <div
            className="grid relative"
            style={{
              gridTemplateColumns: `52px repeat(${days.length}, minmax(105px, 1fr))`,
              height: `${heightPx || GRID_HEIGHT}px`,
            }}
          >
            {/* Time Axis */}
            <div className="relative border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-950/20">
              {hours.map((h) => {
                const top = (h - startHour) * 60 * PX_PER_MINUTE;
                return (
                  <div
                    key={h}
                    className="absolute left-0 right-0 flex justify-center -translate-y-2 text-[10px] font-mono text-zinc-400 tabular-nums"
                    style={{ top: `${top}px` }}
                  >
                    {h < endHour ? `${String(h).padStart(2, '0')}:00` : ''}
                  </div>
                );
              })}
            </div>

            {/* Day Columns */}
            {days.map((day) => {
              const daySlots = slotsByDay.get(day) ?? [];
              return (
                <div
                  key={day}
                  className="relative border-r last:border-r-0 border-zinc-200 dark:border-zinc-800"
                >
                  {hours.map((h) => {
                    const top = (h - startHour) * 60 * PX_PER_MINUTE;
                    return (
                      <div
                        key={h}
                        className="absolute left-0 right-0 border-t border-zinc-100 dark:border-zinc-800/70 pointer-events-none"
                        style={{ top: `${top}px` }}
                      />
                    );
                  })}

                  {daySlots.map((item) => {
                    const clampedStart = Math.max(startHour * 60, item.slot.startMinutes);
                    const clampedEnd = Math.min(endHour * 60, item.slot.endMinutes);
                    if (clampedEnd <= clampedStart) return null;

                    const top = (clampedStart - startHour * 60) * PX_PER_MINUTE + 1;
                    const height = Math.max(22, (clampedEnd - clampedStart) * PX_PER_MINUTE - 2);
                    const widthPct = 100 / item.colTotal;
                    const leftPct = item.colIndex * widthPct;
                    const theme = getCourseColor(item.offer.id, item.colorIndex);
                    const isHighlighted = hoveredOfferId === item.offer.id;
                    const isDimmed = hoveredOfferId !== null && hoveredOfferId !== item.offer.id;
                    const isShared = item.colTotal > 1;

                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-color-idx={item.colorIndex % 8}
                        data-conflict="false"
                        onMouseEnter={() => onHoverOffer(item.offer.id)}
                        onMouseLeave={() => onHoverOffer(null)}
                        onClick={() => onSelectOffer(item.offer)}
                        title={`${item.offer.name}${
                          item.offer.professor ? ` · ${item.offer.professor}` : ''
                        } · ${item.slot.day} ${formatMinutes(item.slot.startMinutes)}–${formatMinutes(
                          item.slot.endMinutes
                        )}${item.slot.type ? ` (${item.slot.type})` : ''}${
                          isShared ? ' · Horário compartilhado' : ''
                        }`}
                        style={{
                          top: `${top}px`,
                          height: `${height}px`,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                        }}
                        className={`gp-cal-block absolute rounded-md border px-1.5 py-0.5 text-left overflow-hidden transition-all cursor-pointer ${
                          theme.bg
                        } ${theme.border} ${theme.text} ${
                          isHighlighted
                            ? 'z-30 ring-2 ring-indigo-500 shadow-md opacity-100'
                            : isDimmed
                              ? 'z-10 opacity-30'
                              : !item.offer.active
                                ? 'z-20 opacity-50 border-dashed'
                                : 'z-20'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-0.5 leading-tight">
                          <span className="font-mono text-[10px] font-bold truncate">
                            {item.offer.name}
                          </span>
                          {!isShared && item.slot.type && (
                            <span className="text-[9px] opacity-80 shrink-0">
                              {item.slot.type === 'Teórica'
                                ? 'Teór'
                                : item.slot.type === 'Prática'
                                  ? 'Prát'
                                  : 'Lab'}
                            </span>
                          )}
                        </div>
                        {height >= 36 && (
                          <div className="text-[9px] opacity-80 truncate leading-tight mt-0.5">
                            {isShared
                              ? item.slot.type === 'Teórica'
                                ? 'Teórica'
                                : item.slot.type ?? 'Aula'
                              : `${formatMinutes(item.slot.startMinutes)}–${formatMinutes(
                                  item.slot.endMinutes
                                )}`}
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
      </div>
    </div>
  );
};
