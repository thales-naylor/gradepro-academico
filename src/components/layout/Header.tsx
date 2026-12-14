import React, { useRef, useState } from 'react';
import {
  CalendarRange,
  ChevronDown,
  Clock,
  Download,
  GitBranch,
  GraduationCap,
  Moon,
  RotateCcw,
  Settings2,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { ActiveTab } from '../../types';
import { AiHubModal } from './AiHubModal';
import { CourseCatalogModal } from './CourseCatalogModal';

const TABS: { id: ActiveTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
  {
    id: 'flowchart',
    label: 'Fluxograma & Progresso',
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
    openAiHub,
    closeAiHub,
    updateSettings,
    exportBackup,
    importBackup,
    refreshCatalogKeepingUser,
    resetProgressOnly,
    resetToDefault,
  } = useAppState();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resetMenuOpen, setResetMenuOpen] = useState(false);
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        importBackup(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-zinc-200 dark:border-zinc-800/80 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md">
      <div className="max-w-[1680px] mx-auto px-3 sm:px-6">
        <div className="h-14 flex items-center justify-between gap-3">
          {/* Brand & Multi-Course Selector */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 dark:bg-indigo-500 flex items-center justify-center text-white shadow-sm">
              <GraduationCap className="w-4.5 h-4.5" />
            </div>
            <button
              type="button"
              onClick={() => setCatalogModalOpen(true)}
              title={`Trocar ou cadastrar curso (Atual: ${activeCatalog.name} — ${activeCatalog.institution})`}
              className="leading-tight text-left hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            >
              <div>
                <div className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                  GradePro
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 max-w-[165px] truncate">
                  {activeCatalog.shortName}
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            </button>
          </div>

          {/* Navigation Tabs */}
          <nav
            aria-label="Módulos principais"
            className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-900/90 p-1 rounded-lg border border-zinc-200/80 dark:border-zinc-800 overflow-x-auto"
          >
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-xs border border-zinc-200/80 dark:border-zinc-700'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  {tab.icon}
                  <span className="hidden md:inline">{tab.label}</span>
                  <span className="md:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 shrink-0 relative">
            {/* Course Catalog / Class Offers Config View (separate from student planning flow) */}
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'classes' ? 'planner' : 'classes')}
              title="Configurar catálogo de turmas e horários disponíveis do curso"
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                activeTab === 'classes'
                  ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs'
                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Catálogo Turmas</span>
            </button>

            {/* AI Dossier & Batch Import Trigger */}
            <button
              type="button"
              onClick={() => openAiHub('dossier')}
              title="Exportar Dossiê para IA (.md), importar plano da IA, calibrar dificuldades ★ ou matérias do SIGA"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">IA & Lote</span>
            </button>

            {/* Current Period & Settings Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen((o) => !o);
                  setResetMenuOpen(false);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
                title="Configurar período atual e limite de créditos"
              >
                <Settings2 className="w-3.5 h-3.5 text-indigo-500" />
                <span className="tabular-nums hidden sm:inline">
                  {state.settings.currentPeriod}º Per · {state.settings.currentSemesterLabel}
                </span>
              </button>

              {settingsOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl p-4 z-50 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Configurações Gerais
                    </span>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(false)}
                      className="text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Período atual do aluno
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={state.settings.currentPeriod}
                      onChange={(e) =>
                        updateSettings({
                          currentPeriod: Math.max(1, Math.min(15, Number(e.target.value) || 1)),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Semestre atual (rótulo)
                    </label>
                    <input
                      type="text"
                      value={state.settings.currentSemesterLabel}
                      onChange={(e) =>
                        updateSettings({ currentSemesterLabel: e.target.value })
                      }
                      placeholder="ex: 2026.2"
                      className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Teto máximo de créditos (UFRJ: 32)
                    </label>
                    <input
                      type="number"
                      min={12}
                      max={60}
                      value={state.settings.maxCreditsLimit ?? 32}
                      onChange={(e) =>
                        updateSettings({
                          maxCreditsLimit: Math.max(12, Number(e.target.value) || 32),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Alerta visual de carga alta (créditos)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={50}
                      value={state.settings.maxCreditsWarning}
                      onChange={(e) =>
                        updateSettings({
                          maxCreditsWarning: Math.max(10, Number(e.target.value) || 26),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Export / Import */}
            <button
              type="button"
              onClick={exportBackup}
              title="Exportar perfil do usuário (.json) — separado do catálogo do app"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Exportar</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Importar perfil do usuário (.json)"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Importar</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />

            {/* Reset Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setResetMenuOpen((o) => !o);
                  setSettingsOpen(false);
                }}
                title="Resetar para Grade Padrão"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Resetar</span>
              </button>

              {resetMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl p-2 z-50 space-y-1">
                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Memória do usuário isolada
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      refreshCatalogKeepingUser();
                      setResetMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 cursor-pointer"
                  >
                    <div className="font-medium text-indigo-600 dark:text-indigo-400">
                      Sincronizar Catálogo Padrão
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Atualiza matriz/turmas mantendo suas matérias, estrelas e cenários.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetProgressOnly();
                      setResetMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 cursor-pointer"
                  >
                    <div className="font-medium">Zerar Apenas Progresso</div>
                    <div className="text-[11px] text-zinc-500">
                      Marca tudo como pendente, mantendo pesos (★), turmas e cenários.
                    </div>
                  </button>
                  <div className="border-t border-zinc-200 dark:border-zinc-800 my-1" />
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          'Tem certeza? Isso apagará seus cenários, estrelas e progresso atual para restaurar o padrão de fábrica.'
                        )
                      ) {
                        resetToDefault(false);
                      }
                      setResetMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 cursor-pointer"
                  >
                    <div className="font-medium">Restaurar Padrão de Fábrica</div>
                    <div className="text-[11px] text-rose-500/80">
                      Sobrescreve todo o perfil com os dados iniciais do curso.
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Theme Toggle */}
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

      {catalogModalOpen && <CourseCatalogModal onClose={() => setCatalogModalOpen(false)} />}
      {aiHubTab && <AiHubModal initialTab={aiHubTab} onClose={closeAiHub} />}
    </>
  );
};
