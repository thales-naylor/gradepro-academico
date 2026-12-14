import type { ThemePalette } from '../types';

export interface ThemeOptionMeta {
  id: ThemePalette;
  name: string;
  subtitle: string;
  /** Swatch colors for previewing Light & Dark modes [bg, surface, accent, secondary] */
  swatches: {
    light: [string, string, string, string];
    dark: [string, string, string, string];
  };
}

export const THEME_OPTIONS: ThemeOptionMeta[] = [
  {
    id: 'moderno',
    name: 'Moderno',
    subtitle: 'Índigo & grafite limpo',
    swatches: {
      light: ['#fafafa', '#ffffff', '#4f46e5', '#e4e4e7'],
      dark: ['#09090b', '#18181b', '#6366f1', '#27272a'],
    },
  },
  {
    id: 'academico',
    name: 'Acadêmico',
    subtitle: 'Sóbrio · papel & marinho',
    swatches: {
      light: ['#f5f0e6', '#fdfbf6', '#23426c', '#ded5c5'],
      dark: ['#141210', '#1d1a17', '#5a82b5', '#2c2722'],
    },
  },
  {
    id: 'pastel',
    name: 'Pastel',
    subtitle: 'Suave · lavanda & névoa',
    swatches: {
      light: ['#f7f4fb', '#fdfcff', '#7e6bb8', '#e6dff0'],
      dark: ['#171520', '#211e2d', '#a794e5', '#312c42'],
    },
  },
  {
    id: 'botanico',
    name: 'Botânico',
    subtitle: 'Calmo · sálvia & floresta',
    swatches: {
      light: ['#f3f7f4', '#fbfdfb', '#2e6f54', '#dae4dd'],
      dark: ['#0f1613', '#17211d', '#58a684', '#24332c'],
    },
  },
];

export function getThemeOption(id?: ThemePalette): ThemeOptionMeta {
  return THEME_OPTIONS.find((t) => t.id === id) ?? THEME_OPTIONS[0];
}
