import React from 'react';
import { GraduationCap, Mail } from 'lucide-react';
import { ClassOffersTab } from './components/classes/ClassOffersTab';
import { FlowchartTab } from './components/flowchart/FlowchartTab';
import { ContactModal } from './components/layout/ContactModal';
import { CourseCatalogModal } from './components/layout/CourseCatalogModal';
import { Header } from './components/layout/Header';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { OnboardingScreen } from './components/layout/OnboardingScreen';
import { SideDrawer } from './components/layout/SideDrawer';
import { ToastContainer } from './components/layout/ToastContainer';
import { TutorialOverlayModal } from './components/layout/TutorialOverlayModal';
import { SemesterPlanTab } from './components/planner/SemesterPlanTab';
import { AppStateProvider, useAppState } from './context/AppStateContext';

const MainShell: React.FC = () => {
  const {
    activeTab,
    showOnboarding,
    catalogModalOpen,
    catalogModalInitialCreate,
    setCatalogModalOpen,
    openContactModal,
  } = useAppState();

  if (showOnboarding) {
    return (
      <>
        <OnboardingScreen />
        {catalogModalOpen && (
          <CourseCatalogModal
            initialCreateMode={catalogModalInitialCreate}
            onClose={() => setCatalogModalOpen(false)}
          />
        )}
        <ContactModal />
        <ToastContainer />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 transition-colors flex flex-col">
      <Header />

      <div className="flex flex-1 min-h-0">
        <SideDrawer />

        <div className="flex-1 min-w-0 flex flex-col">
          <main className="flex-1 min-w-0 px-3 sm:px-6 pt-3 sm:pt-4 pb-6">
            <div className="max-w-[1680px] mx-auto">
              {activeTab === 'flowchart' && <FlowchartTab />}
              {activeTab === 'plan' && <SemesterPlanTab />}
              {activeTab === 'classes' && <ClassOffersTab />}
            </div>
          </main>

          {/* Discreet Global Footer (respects mobile bottom nav clearance) */}
          <footer className="border-t border-zinc-200/80 dark:border-zinc-800/70 px-4 sm:px-6 py-3 pb-24 sm:pb-3.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-2">
              <span>GradePro · Planejador Acadêmico</span>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => openContactModal('suggestion')}
                  className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Envie uma sugestão
                </button>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <button
                  type="button"
                  onClick={() => openContactModal('course_request')}
                  className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  Pedir inclusão de curso
                </button>
              </div>
            </div>
          </footer>
        </div>
      </div>

      <MobileBottomNav />
      <TutorialOverlayModal />
      <ContactModal />
      <ToastContainer />
    </div>
  );
};

export function App() {
  return (
    <AppStateProvider>
      <MainShell />
    </AppStateProvider>
  );
}

export default App;
