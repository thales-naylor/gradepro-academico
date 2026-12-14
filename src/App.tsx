import React from 'react';
import { ClassOffersTab } from './components/classes/ClassOffersTab';
import { FlowchartTab } from './components/flowchart/FlowchartTab';
import { Header } from './components/layout/Header';
import { SideDrawer } from './components/layout/SideDrawer';
import { ToastContainer } from './components/layout/ToastContainer';
import { ScheduleGridTab } from './components/planner/ScheduleGridTab';
import { SemesterPlanTab } from './components/planner/SemesterPlanTab';
import { AppStateProvider, useAppState } from './context/AppStateContext';

const MainShell: React.FC = () => {
  const { activeTab } = useAppState();

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 transition-colors flex flex-col">
      <Header />

      <div className="flex flex-1 min-h-0">
        <SideDrawer />

        <main className="flex-1 min-w-0 px-3 sm:px-6 py-4">
          <div className="max-w-[1680px] mx-auto">
            {activeTab === 'flowchart' && <FlowchartTab />}
            {activeTab === 'plan' && <SemesterPlanTab />}
            {activeTab === 'schedule' && <ScheduleGridTab />}
            {activeTab === 'classes' && <ClassOffersTab />}
          </div>
        </main>
      </div>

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
