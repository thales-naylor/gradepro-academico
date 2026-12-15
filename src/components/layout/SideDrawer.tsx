import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  Download,
  FileJson,
  Mail,
  Palette,
  PanelLeftClose,
  RefreshCw,
  RotateCcw,
  Settings2,
  Sparkles,
  Star,
  Upload,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import { getThemeOption } from '../../utils/themes';
import { ThemeSelector } from './ThemeSelector';

/**
 * Animated retractable left sidebar:
 * - On desktop (lg+): smoothly docks beside main content and collapses to 0 width with CSS transitions.
 * - On mobile (<lg): smoothly slides in/out as a drawer over the page with animated backdrop.
 * - Open by default (configurable inside Settings).
 */
export const SideDrawer: React.FC = () => {
  const {
    state,
    activeCatalog,
    activeTab,
    setActiveTab,
    sidebarOpen,
    setSidebarOpen,
    openCatalogModal,
    openOnboarding,
    openAiHub,
    openContactModal,
    updateSettings,
    exportBackup,
    importBackup,
    refreshCatalogKeepingUser,
    resetProgressOnly,
    resetToDefault,
  } = useAppState();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [themesOpen, setThemesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);

  const activeThemeMeta = getThemeOption(state.settings.themePalette);
  const modeLabel = state.settings.theme === 'dark' ? 'Escuro' : 'Claro';
  const creditCap = state.settings.maxCreditsLimit ?? 32;
  const capLabel = creditCap > 0 ? `${creditCap} cr` : 'livre';

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen, setSidebarOpen]);

  const closeOnMobile = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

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

  const sidebarDefaultOpen = state.settings.sidebarDefaultOpen ?? false;

  return (
    <>
      {/* Mobile Animated Backdrop */}
      <div
        onClick={() => setSidebarOpen(false)}
        aria-hidden={!sidebarOpen}
        className={`fixed inset-0 z-40 bg-black/50 backdrop-blur-xs transition-opacity duration-300 lg:hidden ${
          sidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Animated Docked Sidebar (lg+) / Slide-in Drawer (<lg) */}
      <aside
        aria-label="Barra lateral de opções"
        className={`
          fixed top-[53px] bottom-0 left-0 z-40 w-72 max-w-[86vw] h-[calc(100dvh-53px)]
          lg:sticky lg:top-[53px] lg:h-[calc(100vh-53px)] lg:z-20 lg:shrink-0
          bg-white dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800
          shadow-xl lg:shadow-none flex flex-col overflow-hidden
          transition-all duration-300 ease-out
          ${
            sidebarOpen
              ? 'translate-x-0 opacity-100 lg:w-72'
              : '-translate-x-full opacity-0 pointer-events-none lg:w-0 lg:border-r-0'
          }
        `}
      >
        <div className="w-72 flex flex-col h-full">
          {/* Sidebar Header */}
          <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Menu & Ferramentas
            </span>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              title="Recolher barra lateral"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
              Recolher
            </button>
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
            {/* 1. Course & Catalog */}
            <section className="space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 px-1">
                Curso & Catálogo
              </div>

              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-3 space-y-2">
                <div className="flex items-start gap-2">
                  <BookOpen className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
                      {activeCatalog.name}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {activeCatalog.institution} · {state.courses.length} matérias ·{' '}
                      {state.classOffers.length} turmas
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    closeOnMobile();
                    openCatalogModal(false);
                  }}
                  className="w-full py-1.5 px-2.5 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 cursor-pointer transition-colors"
                >
                  Trocar / Cadastrar Curso
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeOnMobile();
                    openOnboarding();
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 cursor-pointer transition-colors"
                >
                  <Compass className="w-3.5 h-3.5" />
                  Reabrir Assistente Inicial
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('classes');
                  closeOnMobile();
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                  activeTab === 'classes'
                    ? 'border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                    : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-200'
                }`}
              >
                <Clock className="w-4 h-4 text-indigo-500 shrink-0" />
                <div className="text-left">
                  <div>Catálogo de Turmas & Horários</div>
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400 font-normal">
                    Editar horários, professores e notas por turma
                  </div>
                </div>
              </button>
            </section>

            {/* 2. AI & Batch Tools */}
            <section className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 px-1">
                IA &amp; Importação
              </div>

              <button
                type="button"
                onClick={() => {
                  closeOnMobile();
                  openAiHub('import_plan');
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-800 dark:text-zinc-200 cursor-pointer transition-colors"
              >
                <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" />
                <div className="text-left min-w-0">
                  <div className="text-xs font-medium leading-tight">Montar Plano com IA</div>
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                    Copiar situação + importar plano
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  closeOnMobile();
                  openAiHub('batch_import');
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-800 dark:text-zinc-200 cursor-pointer transition-colors"
              >
                <FileJson className="w-4 h-4 text-emerald-500 shrink-0" />
                <div className="text-left min-w-0">
                  <div className="text-xs font-medium leading-tight">Importar Matérias / Turmas</div>
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                    Prompt p/ converter horários/PDF
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  closeOnMobile();
                  openAiHub('difficulties');
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-800 dark:text-zinc-200 cursor-pointer transition-colors"
              >
                <Star className="w-4 h-4 text-amber-500 shrink-0" />
                <div className="text-left min-w-0">
                  <div className="text-xs font-medium leading-tight">Estimar Dificuldades (★)</div>
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                    Calibrar estrelas com IA
                  </div>
                </div>
              </button>
            </section>

            {/* 3. Appearance & Themes (Collapsible Accordion) */}
            <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setThemesOpen((v) => !v)}
                aria-expanded={themesOpen}
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-zinc-50/70 dark:bg-zinc-900/50 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-left cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Palette className="w-4 h-4 text-indigo-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 leading-tight">
                      Aparência & Temas
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                      {activeThemeMeta.name} · {modeLabel}
                    </div>
                  </div>
                </div>
                {themesOpen ? (
                  <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                )}
              </button>
              {themesOpen && (
                <div className="p-2.5 border-t border-zinc-200 dark:border-zinc-800">
                  <ThemeSelector compact />
                </div>
              )}
            </section>

            {/* 4. Academic Settings (Collapsible Accordion) */}
            <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                aria-expanded={settingsOpen}
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-zinc-50/70 dark:bg-zinc-900/50 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-left cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Settings2 className="w-4 h-4 text-indigo-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 leading-tight">
                      Configurações
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                      {state.settings.currentPeriod}º · {state.settings.currentSemesterLabel} · {capLabel}
                    </div>
                  </div>
                </div>
                {settingsOpen ? (
                  <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                )}
              </button>

              {settingsOpen && (
                <div className="p-3 space-y-2.5 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                        Período atual
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={16}
                        value={state.settings.currentPeriod}
                        onChange={(e) =>
                          updateSettings({
                            currentPeriod: Math.max(1, Math.min(16, Number(e.target.value) || 1)),
                          })
                        }
                        className="w-full px-2 py-1 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                        Semestre atual
                      </label>
                      <input
                        type="text"
                        value={state.settings.currentSemesterLabel}
                        onChange={(e) => updateSettings({ currentSemesterLabel: e.target.value })}
                        placeholder="2026.2"
                        className="w-full px-2 py-1 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                        Teto créditos (0 = livre)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={state.settings.maxCreditsLimit ?? 32}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          updateSettings({
                            maxCreditsLimit: Number.isFinite(raw) ? Math.max(0, Math.min(60, raw)) : 0,
                          });
                        }}
                        className="w-full px-2 py-1 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                        Alerta carga alta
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
                        className="w-full px-2 py-1 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                      />
                    </div>

                    <div className="col-span-2">
                      <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                        Teto de jubilamento (períodos · padrão {activeCatalog.totalPeriods * 2})
                      </label>
                      <input
                        type="number"
                        min={activeCatalog.totalPeriods}
                        max={40}
                        value={state.settings.maxCoursePeriods ?? activeCatalog.totalPeriods * 2}
                        onChange={(e) =>
                          updateSettings({
                            maxCoursePeriods: Math.max(
                              activeCatalog.totalPeriods,
                              Number(e.target.value) || activeCatalog.totalPeriods * 2
                            ),
                          })
                        }
                        className="w-full px-2 py-1 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-[11px] text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sidebarDefaultOpen}
                      onChange={(e) => updateSettings({ sidebarDefaultOpen: e.target.checked })}
                      className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                    />
                    Manter barra lateral aberta ao iniciar
                  </label>
                </div>
              )}
            </section>

            {/* 5. Backup & Maintenance (Collapsible Accordion) */}
            <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setBackupOpen((v) => !v)}
                aria-expanded={backupOpen}
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-zinc-50/70 dark:bg-zinc-900/50 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-left cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Download className="w-4 h-4 text-zinc-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 leading-tight">
                      Backup & Manutenção
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                      Exportar · Importar · Resetar
                    </div>
                  </div>
                </div>
                {backupOpen ? (
                  <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                )}
              </button>

              {backupOpen && (
                <div className="p-2.5 space-y-2 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={exportBackup}
                      className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Exportar
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Importar
                    </button>
                  </div>

                  <div className="space-y-1 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                    <button
                      type="button"
                      onClick={() => {
                        refreshCatalogKeepingUser();
                        closeOnMobile();
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-indigo-600 dark:text-indigo-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Sincronizar Catálogo Padrão
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetProgressOnly();
                        closeOnMobile();
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Zerar Apenas Progresso
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            'Tem certeza? Isso apagará seus cenários, estrelas e progresso atual para restaurar o padrão de fábrica.'
                          )
                        ) {
                          resetToDefault(false);
                          closeOnMobile();
                        }
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restaurar Padrão de Fábrica
                    </button>
                  </div>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportFile}
                className="hidden"
              />
            </section>

            {/* 6. Suggestions / Course Request (always easy to reach) */}
            <button
              type="button"
              onClick={() => {
                openContactModal('suggestion');
                closeOnMobile();
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/8 hover:bg-emerald-500/15 text-xs font-medium text-emerald-700 dark:text-emerald-400 cursor-pointer transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              Sugestão ou Pedir Curso
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
