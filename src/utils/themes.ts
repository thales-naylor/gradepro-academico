import type { ThemePalette } from '../types';

export interface ThemeOptionMeta {
  id: ThemePalette;
  name: string;
  subtitle: string;
  /** Swatch colors for previewing Light & Dark modes [bg, surface, accent, border] */
  swatches: {
    light: [string, string, string, string];
    dark: [string, string, string, string];
  };
}

export const THEME_OPTIONS: ThemeOptionMeta[] = [
  {
    id: 'moderno',
    name: 'Moderno',
    subtitle: 'Vidro, índigo e contornos',
    swatches: {
      light: ['#fafafa', '#ffffff', '#4f46e5', '#e4e4e7'],
      dark: ['#09090b', '#18181b', '#6366f1', '#27272a'],
    },
  },
  {
    id: 'academico',
    name: 'Acadêmico',
    subtitle: 'Editorial · papel, serif & bordô',
    swatches: {
      light: ['#f3ede0', '#fdfbf6', '#752733', '#d8ceba'],
      dark: ['#161310', '#211d19', '#a85461', '#363028'],
    },
  },
  {
    id: 'pastel',
    name: 'Pastel',
    subtitle: 'Opaco suave · sem contorno forte',
    swatches: {
      light: ['#faf6f1', '#e4f3eb', '#7660b0', '#e8dfd6'],
      dark: ['#1b1926', '#2e2742', '#b5a2e8', '#312d42'],
    },
  },
  {
    id: 'botanico',
    name: 'Botânico',
    subtitle: 'Fosco calmo · linho & musgo',
    swatches: {
      light: ['#eef2ed', '#f9faf8', '#2f5e41', '#d1dbd0'],
      dark: ['#121814', '#1a231d', '#558f69', '#2b382f'],
    },
  },
];

export function getThemeOption(id?: ThemePalette): ThemeOptionMeta {
  return THEME_OPTIONS.find((t) => t.id === id) ?? THEME_OPTIONS[0];
}
