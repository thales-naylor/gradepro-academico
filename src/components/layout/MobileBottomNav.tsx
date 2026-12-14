import React from 'react';
import { CalendarDays, Columns3, GitBranch } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';

/**
 * Fixed mobile-only Bottom Navigation Bar (< 640px):
 * Gives thumb-level 1-tap access to the 3 core student views:
 *   1. Progresso (Flowchart)
 *   2. Planejar (Semesters Flowchart)
 *   3. Horários (Weekly / Day-by-Day Schedule Grid)
 */
export const MobileBottomNav: React.FC = () => {
  const { activeTab, setActiveTab, planSubView, setPlanSubView } = useAppState();

  const isFlowchart = activeTab === 'flowchart';
  const isSemesters = activeTab === 'plan' && planSubView === 'semesters';
  const isSchedule = activeTab === 'plan' && planSubView === 'schedule';

  return (
    <nav
      aria-label="Navegação inferior"
      className="sm:hidden fixed bottom-0 inset-x-0 z-30 border-t border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md px-2 pt-1.5 pb-safe shadow-[0_-4px_16px_rgba(0,0,0,0.08)]"
    >
      <div className="grid grid-cols-3 gap-1.5 max-w-md mx-auto">
        <button
          type="button"
          onClick={() => setActiveTab('flowchart')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
            isFlowchart
              ? 'bg-indigo-600/12 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
              : 'text-zinc-500 dark:text-zinc-400 active:bg-zinc-100 dark:active:bg-zinc-900'
          }`}
        >
          <GitBranch className="w-4.5 h-4.5" />
          <span>1. Progresso</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPlanSubView('semesters');
            setActiveTab('plan');
          }}
          className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
            isSemesters
              ? 'bg-indigo-600/12 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
              : 'text-zinc-500 dark:text-zinc-400 active:bg-zinc-100 dark:active:bg-zinc-900'
          }`}
        >
          <Columns3 className="w-4.5 h-4.5" />
          <span>2. Planejar</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPlanSubView('schedule');
            setActiveTab('plan');
          }}
          className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
            isSchedule
              ? 'bg-indigo-600/12 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
              : 'text-zinc-500 dark:text-zinc-400 active:bg-zinc-100 dark:active:bg-zinc-900'
          }`}
        >
          <CalendarDays className="w-4.5 h-4.5" />
          <span>Horários</span>
        </button>
      </div>
    </nav>
  );
};
