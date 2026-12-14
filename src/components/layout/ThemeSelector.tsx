import React from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { ThemePalette } from '../../types';
import { THEME_OPTIONS } from '../../utils/themes';

interface ThemeSelectorProps {
  compact?: boolean;
  onSelect?: () => void;
}

/**
 * Visual appearance selector with Light/Dark mode toggle + 4 distinct color palettes
 * (Moderno, Acadêmico, Pastel, Botânico), each supporting both Light and Dark modes.
 */
export const ThemeSelector: React.FC<ThemeSelectorProps> = ({ compact = false, onSelect }) => {
  const { state, updateSettings } = useAppState();
  const mode = state.settings.theme;
  const activePalette: ThemePalette = state.settings.themePalette ?? 'moderno';

  return (
    <div className="space-y-2.5">
      {/* Light / Dark Mode Switch */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => updateSettings({ theme: 'light' })}
          className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
            mode === 'light'
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs border border-zinc-200/80 dark:border-zinc-700'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          <Sun className="w-3.5 h-3.5 text-amber-500" />
          Claro
        </button>
        <button
          type="button"
          onClick={() => updateSettings({ theme: 'dark' })}
          className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
            mode === 'dark'
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs border border-zinc-200/80 dark:border-zinc-700'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          <Moon className="w-3.5 h-3.5 text-indigo-500" />
          Escuro
        </button>
      </div>

      {/* 4 Theme Palette Cards */}
      <div className="grid grid-cols-2 gap-2">
        {THEME_OPTIONS.map((opt) => {
          const isSelected = activePalette === opt.id;
          const [bg, surface, accent, border] = opt.swatches[mode];
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                updateSettings({ themePalette: opt.id });
                onSelect?.();
              }}
              className={`group text-left rounded-xl border p-2 transition-all cursor-pointer ${
                isSelected
                  ? 'border-indigo-500 ring-1 ring-indigo-500/40 bg-indigo-500/8'
                  : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 bg-white/60 dark:bg-zinc-900/50'
              }`}
            >
              {/* Mini UI Swatch Preview */}
              <div
                className="h-7 rounded-lg p-1.5 flex items-center justify-between gap-1 border mb-1.5"
                style={{ backgroundColor: bg, borderColor: border }}
              >
                <div className="flex items-center gap-1 flex-1">
                  <span
                    className="w-3.5 h-3.5 rounded-md shrink-0 shadow-2xs"
                    style={{ backgroundColor: accent }}
                  />
                  <span
                    className="h-2.5 flex-1 rounded-sm border"
                    style={{ backgroundColor: surface, borderColor: border }}
                  />
                </div>
                {isSelected && (
                  <span
                    className="w-3.5 h-3.5 rounded-full flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: accent }}
                  >
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>

              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 leading-tight">
                {opt.name}
              </div>
              {!compact && (
                <div className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-tight mt-0.5 truncate">
                  {opt.subtitle}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
