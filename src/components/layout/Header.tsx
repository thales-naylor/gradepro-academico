import React, { useState } from 'react';
import {
  CalendarRange,
  GitBranch,
  GraduationCap,
  Moon,
  PanelLeft,
  Sun,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { ActiveTab } from '../../types';
import { AiHubModal } from './AiHubModal';
import { CourseCatalogModal } from './CourseCatalogModal';
import { SideDrawer } from './SideDrawer';

const TABS: { id: ActiveTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
  {
    id: 'flowchart',
    label: 'Fluxograma',
    shortLabel: 'Fluxograma',
    icon: <GitBranch className="w-4 h-4" />,
  },
  {
    id: 'planner',
    label: 'Planejador & Grade',
    shortLabel: 'Planejador',
    icon: <CalendarRange className="w-4 h-4" />,
  },
];

export const Header: React.FC = () => {
  const {
    state,
    activeCatalog,
    activeTab,
    setActiveTab,
    aiHubTab,
    closeAiHub,
    updateSettings,
  } = useAppState();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-zinc-200 dark:border-zinc-800/80 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md">
        <div className="max-w-[1680px] mx-auto px-3 sm:px-6">
          <div className="h-13 flex items-center justify-between gap-3">
            {/* Left: Retractable Sidebar Toggle + Clean Brand */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                title="Abrir menu lateral (Curso, Catálogo de Turmas, IA, Configurações e Backup)"
                aria-label="Abrir menu lateral"
                className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
              >
                <PanelLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-indigo-600 dark:bg-indigo-500 flex items-center justify-center text-white shadow-xs">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div className="leading-tight hidden sm:block">
                  <div className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                    GradePro
                  </div>
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400 max-w-[160px] truncate">
                    {activeCatalog.shortName}
                  </div>
                </div>
              </div>
            </div>

            {/* Center: Only the 2 Primary Student Views */}
            <nav
              aria-label="Módulos principais"
              className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-900/90 p-1 rounded-lg border border-zinc-200/80 dark:border-zinc-800"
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

            {/* Right: Minimal Status Pill + Theme Toggle */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                title="Período atual — clique para abrir configurações"
                className="hidden md:inline-flex items-center px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 tabular-nums transition-colors cursor-pointer"
              >
                {state.settings.currentPeriod}º Per · {state.settings.currentSemesterLabel}
              </button>

              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    theme: state.settings.theme === 'dark' ? 'light' : 'dark',
                  })
                }
                title={
                  state.settings.theme === 'dark'
                    ? 'Alternar para Light Mode'
                    : 'Alternar para Dark Mode'
                }
                aria-label="Alternar tema"
                className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
              >
                {state.settings.theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-indigo-600" />
                )}
              </button>
            </div>
          </div>
        </div>
      </header>

      <SideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onOpenCatalogModal={() => setCatalogModalOpen(true)}
      />
      {catalogModalOpen && <CourseCatalogModal onClose={() => setCatalogModalOpen(false)} />}
      {aiHubTab && <AiHubModal initialTab={aiHubTab} onClose={closeAiHub} />}
    </>
  );
};
