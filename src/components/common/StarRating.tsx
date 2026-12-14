import React, { useState } from 'react';
import { Star } from 'lucide-react';
import type { DifficultyLevel } from '../../types';
import { clampDifficulty, formatDifficultyValue } from '../../utils/storage';

export function getDifficultyLabel(difficulty: number): string {
  const val = clampDifficulty(difficulty);
  const formatted = formatDifficultyValue(val);
  if (val <= 1) return `${formatted} ★ — Muito Fácil`;
  if (val <= 2) return `${formatted} ★ — Fácil`;
  if (val <= 3) return `${formatted} ★ — Moderada`;
  if (val <= 4) return `${formatted} ★ — Difícil`;
  return `${formatted} ★ — Muito Difícil`;
}

export function getDifficultyBadgeColors(difficulty: number): string {
  if (difficulty <= 2) {
    return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  }
  if (difficulty <= 3) {
    return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
  }
  if (difficulty <= 4) {
    return 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30';
  }
  return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
}

function getStarActiveColor(value: number): string {
  if (value <= 2) return 'text-emerald-500 fill-emerald-500';
  if (value <= 3) return 'text-amber-500 fill-amber-500';
  if (value <= 4) return 'text-orange-500 fill-orange-500';
  return 'text-rose-500 fill-rose-500';
}

interface StarRatingProps {
  value: DifficultyLevel;
  onChange?: (next: DifficultyLevel) => void;
  size?: 'xs' | 'sm' | 'md';
  readOnly?: boolean;
  showLabel?: boolean;
  showNumericValue?: boolean;
}

/**
 * Interactive 0.5–5.0 star selector (0.5 increments).
 * Click left half of a star for X.5, right half for X.0.
 */
export const StarRating: React.FC<StarRatingProps> = ({
  value,
  onChange,
  size = 'sm',
  readOnly = false,
  showLabel = false,
  showNumericValue = false,
}) => {
  const [hoverValue, setHoverValue] = useState<number | null>(null);
  const clamped = clampDifficulty(value);
  const displayValue = hoverValue ?? clamped;

  const starPositions = [1, 2, 3, 4, 5];
  const iconCls =
    size === 'xs' ? 'w-3.5 h-3.5' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  const activeColor = getStarActiveColor(displayValue);

  const handleSelect = (e: React.MouseEvent, nextVal: number) => {
    e.stopPropagation();
    if (!readOnly) onChange?.(clampDifficulty(nextVal));
  };

  return (
    <div
      className="inline-flex items-center gap-1.5"
      title={getDifficultyLabel(displayValue)}
      onMouseLeave={() => setHoverValue(null)}
    >
      <div className="inline-flex items-center gap-0.5">
        {starPositions.map((pos) => {
          const halfVal = pos - 0.5;
          const fullVal = pos;
          const isFull = displayValue >= fullVal;
          const isHalf = !isFull && displayValue >= halfVal;

          return (
            <div
              key={pos}
              className={`relative inline-flex items-center justify-center ${iconCls} ${
                readOnly ? 'cursor-default' : 'transition-transform hover:scale-110'
              }`}
            >
              {/* Base empty star */}
              <Star
                className={`${iconCls} text-zinc-300 dark:text-zinc-700 fill-transparent`}
              />

              {/* Full star overlay */}
              {isFull && (
                <Star
                  className={`${iconCls} absolute inset-0 transition-colors ${activeColor}`}
                />
              )}

              {/* Half star overlay (left 50% clipped) */}
              {isHalf && (
                <span className="absolute inset-0 overflow-hidden w-1/2 pointer-events-none">
                  <Star className={`${iconCls} transition-colors ${activeColor}`} />
                </span>
              )}

              {/* Interactive left (X.5) & right (X.0) hit zones */}
              {!readOnly && (
                <>
                  <button
                    type="button"
                    onMouseEnter={() => setHoverValue(halfVal)}
                    onClick={(e) => handleSelect(e, halfVal)}
                    aria-label={getDifficultyLabel(halfVal)}
                    title={getDifficultyLabel(halfVal)}
                    className="absolute inset-y-0 left-0 w-1/2 cursor-pointer focus:outline-none"
                  />
                  <button
                    type="button"
                    onMouseEnter={() => setHoverValue(fullVal)}
                    onClick={(e) => handleSelect(e, fullVal)}
                    aria-label={getDifficultyLabel(fullVal)}
                    title={getDifficultyLabel(fullVal)}
                    className="absolute inset-y-0 right-0 w-1/2 cursor-pointer focus:outline-none"
                  />
                </>
              )}
            </div>
          );
        })}
      </div>

      {showNumericValue && !showLabel && (
        <span className="text-[11px] font-mono font-semibold tabular-nums text-zinc-600 dark:text-zinc-300 min-w-[2.1rem]">
          {formatDifficultyValue(displayValue)}★
        </span>
      )}

      {showLabel && (
        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300 tabular-nums">
          {getDifficultyLabel(displayValue)}
        </span>
      )}
    </div>
  );
};
