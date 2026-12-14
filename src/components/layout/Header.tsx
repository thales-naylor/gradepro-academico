import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarRange,
  GitBranch,
  GraduationCap,
  HelpCircle,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { ActiveTab } from '../../types';
import { getThemeOption } from '../../utils/themes';
import { AiHubModal } from './AiHubModal';
import { CourseCatalogModal } from './CourseCatalogModal';
import { ThemeSelector } from './ThemeSelector';

const TABS: { id: ActiveTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
  {
    id: 'flowchart',
    label: '1. Meu Progresso',
    shortLabel: '1. Progresso',
    icon: <GitBranch className="w-3.5 h-3.5" />,
  },
  {
    id: 'plan',
    label: '2. Planejar & Horários',
    shortLabel: '2. Planejar',
    icon: <CalendarRange className="w-3.5 h-3.5" />,
  },
];

export const Header: React.FC = () => {
  const {
    state,
    activeCatalog,
    activeTab,
    setActiveTab,
    sidebarOpen,
    toggleSidebar,
    catalogModalOpen,
    catalogModalInitialCreate,
    setCatalogModalOpen,
    openTutorial,
    aiHubTab,
    closeAiHub,
  } = useAppState();

  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);
  const activeThemeMeta = getThemeOption(state.settings.themePalette);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [themeMenuOpen]);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-zinc-200 dark:border-zinc-800/80 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md">
        <div className="px-3 sm:px-5">
          <div className="h-[52px] flex items-center justify-between gap-3">
            {/* Left: Eye-catching Sidebar Toggle + Brand */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={toggleSidebar}
                title={
                  sidebarOpen
                    ? 'Recolher barra lateral'
                    : 'Abrir menu lateral (Curso, Catálogo de Turmas, IA, Configurações e Backup)'
                }
                aria-label={sidebarOpen ? 'Recolher barra lateral' : 'Abrir barra lateral'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                  sidebarOpen
                    ? 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                    : 'border-indigo-500/50 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 shadow-xs'
                }`}
              >
                {sidebarOpen ? (
                  <PanelLeftClose className="w-4 h-4" />
                ) : (
                  <>
                    <PanelLeftOpen className="w-4 h-4" />
                    <span className="hidden sm:inline">Menu · IA & Opções</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-indigo-600 dark:bg-indigo-500 flex items-center justify-center text-white shadow-xs shrink-0">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div className="leading-tight min-w-0">
                  <div className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                    GradePro
                  </div>
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400 max-w-[140px] sm:max-w-[165px] truncate">
                    {activeCatalog.shortName}
                  </div>
                </div>
              </div>
            </div>

            {/* Center: Only on sm+ (mobile uses fixed Bottom Navigation Bar) */}
            <nav
              aria-label="Módulos principais"
              className="hidden sm:flex items-center gap-1 bg-zinc-100 dark:bg-zinc-900/90 p-1 rounded-lg border border-zinc-200/80 dark:border-zinc-800"
            >
              {TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                      isActive
                        ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-xs border border-zinc-200/80 dark:border-zinc-700'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-transparent'
                    }`}
                  >
                    {tab.icon}
                    <span className="hidden sm:inline">{tab.label}</span>
                    <span className="sm:hidden">{tab.shortLabel}</span>
                  </button>
                );
              })}
            </nav>

            {/* Right: Tutorial Button + Minimal Period Badge + Multi-Theme Popover */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => openTutorial()}
                title="Abrir tutorial animado desta tela"
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 transition-colors cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">Tutorial</span>
              </button>

              <button
                type="button"
                onClick={toggleSidebar}
                title="Período atual — clique para abrir/fechar configurações"
                className="hidden lg:inline-flex items-center px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 tabular-nums transition-colors cursor-pointer"
              >
                {state.settings.currentPeriod}º Per · {state.settings.currentSemesterLabel}
              </button>

              <div ref={themeMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setThemeMenuOpen((o) => !o)}
                  title="Escolher tema e modo Claro/Escuro"
                  aria-label="Selecionar tema"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    themeMenuOpen
                      ? 'border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {state.settings.theme === 'dark' ? (
                    <Moon className="w-3.5 h-3.5 text-indigo-400" />
                  ) : (
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                  )}
                  <span className="hidden sm:inline">{activeThemeMeta.name}</span>
                  <Palette className="w-3.5 h-3.5 opacity-70" />
                </button>

                {themeMenuOpen && (
                  <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl p-3.5 z-50 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        Aparência & Temas
                      </span>
                      <span className="text-[10px] text-zinc-400">4 estilos × Claro/Escuro</span>
                    </div>
                    <ThemeSelector />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {catalogModalOpen && (
        <CourseCatalogModal
          initialCreateMode={catalogModalInitialCreate}
          onClose={() => setCatalogModalOpen(false)}
        />
      )}
      {aiHubTab && <AiHubModal initialTab={aiHubTab} onClose={closeAiHub} />}
    </>
  );
};
