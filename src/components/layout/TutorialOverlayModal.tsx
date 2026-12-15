import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  BookMarked,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Columns3,
  FileText,
  GitBranch,
  GripVertical,
  Lock,
  MousePointer2,
  Palette,
  Pin,
  Plus,
  ShieldAlert,
  Sparkles,
  Star,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import { type TutorialContext, useAppState } from '../../context/AppStateContext';

/* ============================================================================
   CONTEXTUAL MINI ANIMATED DEMOS (theme-aware, 60fps, zero video weight)
   ============================================================================ */

const AnimFlowchartDemo: React.FC = () => {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setPhase((p) => (p + 1) % 4);
    }, 1500);
    return () => window.clearInterval(id);
  }, []);

  const isXray = phase === 3;
  const centerState =
    phase === 0
      ? { label: '○ Liberada', cls: 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900' }
      : phase === 1
        ? { label: '● Cursando', cls: 'border-sky-500 bg-sky-500/12 text-sky-900 dark:text-sky-100' }
        : { label: '● Concluída', cls: 'border-emerald-500 bg-emerald-500/12 text-emerald-900 dark:text-emerald-100' };

  return (
    <div className="w-full max-w-lg mx-auto flex items-center justify-center gap-3 sm:gap-4 px-2">
      <div
        className={`relative w-36 rounded-xl border p-2.5 transition-all duration-300 ${
          isXray
            ? 'border-amber-500 ring-2 ring-amber-400/70 bg-amber-500/10 scale-[1.03]'
            : 'border-emerald-500/40 bg-emerald-500/8 opacity-80'
        }`}
      >
        {isXray && (
          <span className="absolute -top-2 right-2 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-500 text-white shadow-xs">
            Pré-req
          </span>
        )}
        <div className="font-mono text-[10px] font-bold">MAC128</div>
        <div className="text-[11px] font-medium truncate">Cálculo II</div>
        <div className="mt-1.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
          ● Concluída
        </div>
      </div>

      <div className="relative">
        <div
          className={`relative w-40 rounded-xl border-2 p-3 transition-all duration-300 shadow-md ${
            centerState.cls
          } ${isXray ? 'ring-2 ring-indigo-500 border-indigo-500' : ''}`}
        >
          {isXray && (
            <span className="absolute -top-2 right-2 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-indigo-600 text-white">
              <Pin className="w-2.5 h-2.5" /> Fixada
            </span>
          )}
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-bold">MAT101</span>
            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
              <Star className="w-2.5 h-2.5 fill-current" /> 4.0
            </span>
          </div>
          <div className="text-xs font-semibold truncate mt-0.5">Circuitos I</div>
          <div className="mt-2 text-[10px] font-semibold">{centerState.label}</div>
        </div>

        <div
          className={`absolute -bottom-3 -right-2 flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shadow-md transition-all duration-300 ${
            isXray
              ? 'bg-indigo-600 text-white'
              : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
          }`}
        >
          <MousePointer2 className="w-3 h-3" />
          {isXray ? 'Botão direito' : 'Clique'}
        </div>
      </div>

      <div
        className={`relative w-36 rounded-xl border p-2.5 transition-all duration-300 ${
          isXray
            ? 'border-cyan-500 ring-2 ring-cyan-400/70 bg-cyan-500/10 scale-[1.03]'
            : 'border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/70 opacity-75'
        }`}
      >
        {isXray && (
          <span className="absolute -top-2 right-2 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-cyan-600 text-white shadow-xs">
            Desbloqueia
          </span>
        )}
        <div className="font-mono text-[10px] font-bold">EST201</div>
        <div className="text-[11px] font-medium truncate">Estatística I</div>
        <div className="mt-1.5 text-[10px] text-zinc-500">○ Próximo per.</div>
      </div>
    </div>
  );
};

const AnimElectivesDemo: React.FC = () => {
  const [picked, setPicked] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setPicked((p) => !p), 1900);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="w-full max-w-md mx-auto flex items-center justify-center gap-3 px-2">
      {/* Clean Flowchart side */}
      <div className="w-44 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2.5 space-y-1.5">
        <div className="text-[10px] font-bold text-zinc-500 uppercase">Fluxograma limpo</div>
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 px-2 py-1.5 text-[10px]">
          <span className="font-mono font-bold">OBR</span> · Matéria Obrigatória
        </div>
        <div
          className={`rounded-lg border px-2 py-1.5 text-[10px] transition-all duration-300 ${
            picked
              ? 'border-sky-500 bg-sky-500/12 text-sky-800 dark:text-sky-200 scale-[1.02]'
              : 'border-dashed border-zinc-300 dark:border-zinc-700 text-zinc-400'
          }`}
        >
          {picked ? '✓ Fitoterapia (Restrita)' : '○ Vaga de Eletiva'}
        </div>
      </div>

      {/* Electives Catalog Drawer side */}
      <div className="w-48 rounded-xl border border-sky-500/45 bg-sky-500/6 p-2.5 space-y-1.5 shadow-sm">
        <div className="flex items-center gap-1 text-[10px] font-bold text-sky-700 dark:text-sky-300">
          <BookMarked className="w-3.5 h-3.5" /> Catálogo de Eletivas
        </div>
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 py-1.5 flex items-center justify-between gap-1 text-[10px]">
          <span className="truncate font-medium">Fitoterapia</span>
          <span
            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-semibold transition-colors ${
              picked ? 'bg-indigo-600 text-white' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
            }`}
          >
            {picked ? <Check className="w-2.5 h-2.5" /> : <Plus className="w-2.5 h-2.5" />}
            {picked ? 'No plano' : 'Incluir'}
          </span>
        </div>
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white/70 dark:bg-zinc-900/70 px-2 py-1 text-[10px] text-zinc-400 truncate">
          + 50 optativas guardadas...
        </div>
      </div>
    </div>
  );
};

const AnimBlockedDemo: React.FC = () => {
  const days = ['SEG', 'TER', 'QUA', 'QUI', 'SEX'];
  const hours = ['08h', '10h', '13h', '15h'];
  return (
    <div className="w-full max-w-md mx-auto space-y-2.5">
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden shadow-sm">
        <div className="grid grid-cols-6 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 text-[10px] font-semibold text-center">
          <div className="py-1 text-zinc-400 border-r border-zinc-200 dark:border-zinc-800">
            Hora
          </div>
          {days.map((d) => (
            <div
              key={d}
              className="py-1 border-r last:border-r-0 border-zinc-200 dark:border-zinc-800"
            >
              {d}
            </div>
          ))}
        </div>

        <div className="relative grid grid-cols-6">
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70 border-r border-zinc-200 dark:border-zinc-800 text-[10px] font-mono text-zinc-400 text-center">
            {hours.map((h) => (
              <div key={h} className="h-7 flex items-center justify-center">
                {h}
              </div>
            ))}
          </div>

          {days.map((d) => {
            const isPaintedDay = d === 'SEG' || d === 'QUA' || d === 'SEX';
            return (
              <div
                key={d}
                className="relative divide-y divide-zinc-100 dark:divide-zinc-800/70 border-r last:border-r-0 border-zinc-200 dark:border-zinc-800"
              >
                {hours.map((h) => (
                  <div key={h} className="h-7" />
                ))}
                {isPaintedDay && (
                  <div className="gp-anim-paint absolute inset-x-0.5 top-0.5 rounded-md bg-rose-500/80 text-white text-[9px] font-semibold flex items-center justify-center overflow-hidden shadow-xs">
                    Proibido
                  </div>
                )}
                {d === 'SEX' && (
                  <div className="gp-anim-cursor absolute right-1 top-1 z-10 text-zinc-900 dark:text-white drop-shadow">
                    <MousePointer2 className="w-4 h-4 fill-current" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px]">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-mono font-semibold">
          <Ban className="w-3 h-3" /> SEG · QUA · SEX 08:00–12:00
        </span>
        <span className="px-2 py-0.5 rounded-md bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 font-medium">
          Todos os períodos
        </span>
      </div>
    </div>
  );
};

const AnimDragPinDemo: React.FC = () => (
  <div className="w-full max-w-md mx-auto flex items-start justify-center gap-4 px-2">
    <div className="w-44 rounded-xl border border-indigo-500/45 bg-indigo-500/5 p-2.5 space-y-2">
      <div className="flex items-center justify-between text-[11px] font-bold">
        <span>2026.2 · 5º</span>
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px]">
          <Lock className="w-2.5 h-2.5" /> Fixo
        </span>
      </div>

      <div className="rounded-lg border border-indigo-500/60 bg-white dark:bg-zinc-900 p-2 text-[10px]">
        <div className="flex items-center justify-between">
          <span className="font-mono font-bold">EST201</span>
          <span className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-indigo-600 text-white text-[9px]">
            <Pin className="w-2.5 h-2.5" />
          </span>
        </div>
        <div className="text-zinc-500 truncate">Estatística I · Prof. X</div>
      </div>

      <div className="gp-anim-drag relative z-20 rounded-lg border border-indigo-400 bg-white dark:bg-zinc-900 p-2 text-[10px]">
        <div className="flex items-center gap-1">
          <GripVertical className="w-3 h-3 text-indigo-500" />
          <span className="font-mono font-bold">MET204</span>
        </div>
        <div className="text-zinc-500 truncate pl-4">Metodologia Científica</div>
      </div>
    </div>

    <div className="w-44 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white/70 dark:bg-zinc-900/60 p-2.5 space-y-2">
      <div className="flex items-center justify-between text-[11px] font-bold">
        <span>2027.1 · 6º</span>
        <span className="px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-zinc-500 text-[9px]">
          Auto
        </span>
      </div>
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 text-[10px]">
        <div className="font-mono font-bold">TCC301</div>
        <div className="text-zinc-500 truncate">Seminário de Pesquisa</div>
      </div>
      <div className="h-[44px] rounded-lg border border-dashed border-indigo-400/60 bg-indigo-500/5 flex items-center justify-center text-[9px] text-indigo-500 font-medium">
        Solte aqui
      </div>
    </div>
  </div>
);

const AnimBalanceDemo: React.FC = () => (
  <div className="w-full max-w-md mx-auto space-y-3">
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold shadow-xs">
        <Sparkles className="w-3.5 h-3.5" /> Auto-Balancear
      </span>
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold">
        <CheckCircle2 className="w-3.5 h-3.5" /> Até 2029.2 · Sem atraso
      </span>
    </div>

    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
      <div className="flex items-end justify-around h-28 gap-4 px-2">
        {[
          { term: '2026.2', cls: 'gp-anim-bar-1 bg-indigo-500', tag: 'Mais pesado' },
          { term: '2027.1', cls: 'gp-anim-bar-2 bg-indigo-500/90', tag: 'Equilibrado' },
          { term: '2027.2', cls: 'gp-anim-bar-3 bg-indigo-400', tag: 'Leve' },
          { term: '2028.1', cls: 'gp-anim-bar-4 bg-emerald-500', tag: 'Estágio!' },
        ].map((b) => (
          <div key={b.term} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
            <div className="w-full max-w-[44px] h-full flex items-end">
              <div className={`w-full rounded-t-lg transition-all ${b.cls}`} />
            </div>
            <span className="font-mono text-[10px] font-semibold">{b.term}</span>
            <span className="text-[9px] text-zinc-400">{b.tag}</span>
          </div>
        ))}
      </div>
    </div>

    <div className="flex items-center justify-center gap-2 text-[10px] text-zinc-500 dark:text-zinc-400">
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">
        <ShieldAlert className="w-3 h-3 text-rose-500" /> Jubilamento: 2× duração
      </span>
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300">
        <Undo2 className="w-3 h-3" /> Desfazer em 1 clique
      </span>
    </div>
  </div>
);

const AnimScheduleDemo: React.FC = () => (
  <div className="w-full max-w-md mx-auto space-y-2.5">
    <div className="flex items-center justify-between text-[11px]">
      <div className="flex items-center gap-1">
        <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white font-mono font-semibold">
          2026.2
        </span>
        <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-500 font-mono">
          2027.1
        </span>
        <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-500 font-mono">
          2027.2
        </span>
      </div>
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
        <Check className="w-3 h-3" /> 0 choques · .ics
      </span>
    </div>

    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2.5 grid grid-cols-5 gap-1.5 h-32">
      <div className="space-y-1.5">
        <div className="text-[9px] text-center font-semibold text-zinc-400">SEG</div>
        <div className="gp-anim-pop rounded-md bg-indigo-500/20 border border-indigo-500/50 p-1 text-[9px] font-mono font-bold text-indigo-700 dark:text-indigo-200">
          EST201
        </div>
        <div className="rounded-md bg-emerald-500/20 border border-emerald-500/50 p-1 text-[9px] font-mono font-bold text-emerald-700 dark:text-emerald-200">
          MAC238
        </div>
      </div>
      <div className="space-y-1.5">
        <div className="text-[9px] text-center font-semibold text-zinc-400">TER</div>
        <div className="rounded-md bg-sky-500/20 border border-sky-500/50 p-1 text-[9px] font-mono font-bold text-sky-700 dark:text-sky-200 mt-4">
          MET204
        </div>
      </div>
      <div className="space-y-1.5">
        <div className="text-[9px] text-center font-semibold text-zinc-400">QUA</div>
        <div className="gp-anim-pop rounded-md bg-indigo-500/20 border border-indigo-500/50 p-1 text-[9px] font-mono font-bold text-indigo-700 dark:text-indigo-200">
          EST201
        </div>
        <div className="rounded-md bg-emerald-500/20 border border-emerald-500/50 p-1 text-[9px] font-mono font-bold text-emerald-700 dark:text-emerald-200">
          MAC238
        </div>
      </div>
      <div className="space-y-1.5">
        <div className="text-[9px] text-center font-semibold text-zinc-400">QUI</div>
        <div className="rounded-md bg-sky-500/20 border border-sky-500/50 p-1 text-[9px] font-mono font-bold text-sky-700 dark:text-sky-200 mt-4">
          MET204
        </div>
      </div>
      <div className="space-y-1.5">
        <div className="text-[9px] text-center font-semibold text-zinc-400">SEX</div>
        <div className="hatch-blocked rounded-md border border-rose-500/40 p-1 h-20 flex items-center justify-center text-[9px] font-semibold text-rose-600 dark:text-rose-400 text-center">
          Bloqueado (Estágio)
        </div>
      </div>
    </div>
  </div>
);

const AnimViewSwitchDemo: React.FC = () => {
  const [view, setView] = useState<'semesters' | 'schedule'>('semesters');

  useEffect(() => {
    const id = window.setInterval(() => {
      setView((v) => (v === 'semesters' ? 'schedule' : 'semesters'));
    }, 1900);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="w-full max-w-md mx-auto space-y-3">
      {/* Simulated Big Top Switcher */}
      <div className="flex justify-center">
        <div className="inline-flex rounded-xl border border-indigo-500/35 bg-white dark:bg-zinc-900 p-1 gap-1 shadow-sm">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all duration-300 ${
              view === 'semesters'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
            Fluxograma de Semestres
          </div>
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all duration-300 ${
              view === 'schedule'
                ? 'bg-indigo-600 text-white shadow-xs scale-[1.03]'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Grade Horária Semanal
          </div>
        </div>
      </div>

      {/* Animated Content Preview */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 h-28 flex items-center justify-center transition-all duration-300">
        {view === 'semesters' ? (
          <div className="w-full grid grid-cols-3 gap-2">
            {['2026.2 · 5º', '2027.1 · 6º', '2027.2 · 7º'].map((t, i) => (
              <div
                key={t}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-2 space-y-1"
              >
                <div className="font-mono text-[10px] font-bold">{t}</div>
                <div className="h-2.5 rounded bg-indigo-500/25 w-full" />
                <div className="h-2.5 rounded bg-indigo-500/20 w-4/5" />
                {i === 0 && (
                  <div className="text-[9px] font-semibold text-indigo-600 dark:text-indigo-400 pt-0.5">
                    Ver Grade Horária →
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="w-full grid grid-cols-5 gap-1.5 h-full items-stretch">
            {['SEG', 'TER', 'QUA', 'QUI', 'SEX'].map((d, i) => (
              <div key={d} className="flex flex-col gap-1">
                <div className="text-[9px] font-semibold text-center text-zinc-400">{d}</div>
                {i % 2 === 0 ? (
                  <div className="flex-1 rounded bg-indigo-500/25 border border-indigo-500/50 text-[9px] font-mono font-bold text-indigo-700 dark:text-indigo-200 flex items-center justify-center">
                    Aula
                  </div>
                ) : (
                  <div className="flex-1 mt-3 rounded bg-emerald-500/25 border border-emerald-500/50 text-[9px] font-mono font-bold text-emerald-700 dark:text-emerald-200 flex items-center justify-center">
                    Lab
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const AnimMenuPowerDemo: React.FC = () => (
  <div className="w-full max-w-md mx-auto flex items-center justify-center gap-3">
    <div className="gp-anim-slide w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 shadow-md grid grid-cols-2 gap-2 text-[11px]">
      <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/8 p-2 space-y-0.5">
        <div className="flex items-center gap-1.5 font-semibold text-indigo-700 dark:text-indigo-300">
          <Sparkles className="w-3.5 h-3.5" /> Qualquer Curso
        </div>
        <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
          Prompt padrão p/ IA importar qualquer faculdade
        </div>
      </div>

      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/8 p-2 space-y-0.5">
        <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
          <Clock className="w-3.5 h-3.5" /> Mapa de Turmas
        </div>
        <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
          Todas as turmas na grade + cadastro por arraste
        </div>
      </div>

      <div className="rounded-lg border border-amber-500/30 bg-amber-500/8 p-2 space-y-0.5">
        <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
          <FileText className="w-3.5 h-3.5" /> Dossiê p/ IA
        </div>
        <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
          Exporte .md pro Gemini/AGY e importe a grade
        </div>
      </div>

      <div className="rounded-lg border border-violet-500/30 bg-violet-500/8 p-2 space-y-0.5">
        <div className="flex items-center gap-1.5 font-semibold text-violet-700 dark:text-violet-300">
          <Palette className="w-3.5 h-3.5" /> 4 Temas
        </div>
        <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
          Moderno, Acadêmico, Pastel e Botânico
        </div>
      </div>
    </div>
  </div>
);

interface SlideDef {
  badge: string;
  title: string;
  description: string;
  tips: string[];
  icon: React.ReactNode;
  demo: React.ReactNode;
}

const SLIDES_BY_CONTEXT: Record<TutorialContext, { label: string; slides: SlideDef[] }> = {
  flowchart: {
    label: 'Guia · 1. Meu Progresso (Fluxograma)',
    slides: [
      {
        badge: 'Fluxograma · Status & Pré-requisitos',
        title: 'Marque o que você já fez e veja o que destrava',
        description:
          'Configure sua situação atual em segundos. Cada matéria concluída libera automaticamente as seguintes no Fluxograma.',
        tips: [
          'Clique em qualquer card para alternar: Pendente → Cursando → Concluída.',
          'Botão direito (ou ícone 📌) no card trava os pré-requisitos e dependentes na tela.',
          'Precisa corrigir algum pré-requisito desatualizado? Use o botão "Pré-requisitos".',
        ],
        icon: <GitBranch className="w-4 h-4" />,
        demo: <AnimFlowchartDemo />,
      },
      {
        badge: 'Fluxograma · Eletivas & Dificuldade ★',
        title: 'Escolha só as Eletivas que quiser e calibre as estrelas ★',
        description:
          'Seu Fluxograma fica limpo só com as obrigatórias e vagas de eletiva — todas as optativas do catálogo ficam organizadas no botão "Eletivas".',
        tips: [
          'Abra "Eletivas" para escolher as optativas que quer cursar (ou informe quantas precisa fazer para o balanceador escolher por você!).',
          'Use "Calibrar ★" para dar notas de 0.5 a 5 estrelas — o balanceador equilibra os semestres por dificuldade.',
          'Terminou? Clique em "Próximo passo: Planejar Semestres →"!',
        ],
        icon: <BookMarked className="w-4 h-4" />,
        demo: <AnimElectivesDemo />,
      },
    ],
  },
  plan: {
    label: 'Guia · 2. Planejar Semestres & Auto-Balancear',
    slides: [
      {
        badge: 'Planejamento · Horários Proibidos',
        title: 'Pinte primeiro seus horários indisponíveis na grade',
        description:
          'Antes de balancear, marque na faixa superior os turnos em que você faz estágio, trabalha ou quer folga — sem precisar digitar nada.',
        tips: [
          'Clique em "Pintar horários proibidos" e arraste o mouse em retângulo por dias e horários.',
          'Escolha se vale para "Todos os períodos" ou só períodos específicos.',
          'Motivo é opcional: pode deixar vazio se for apenas horário livre.',
        ],
        icon: <Ban className="w-4 h-4" />,
        demo: <AnimBlockedDemo />,
      },
      {
        badge: 'Planejamento · Arrastar & Fixar',
        title: 'Arraste matérias e fixe (📌 / 🔒) suas escolhas pessoais',
        description:
          'Quer fazer uma matéria específica no próximo período (ou deixar um semestre pronto)? Trave o que quiser antes de rodar o balanceador.',
        tips: [
          'Arraste cards entre períodos para reorganizar como num fluxograma.',
          '📌 Fixa uma matéria (e a turma dela) naquele período; 🔒 trava o período inteiro.',
          'O aviso no topo calcula na hora se suas escolhas atrasam a formatura em +1 semestre.',
        ],
        icon: <Pin className="w-4 h-4" />,
        demo: <AnimDragPinDemo />,
      },
      {
        badge: 'Planejamento · Auto-Balanceador',
        title: 'Balanceie o resto com prazo máximo, Estágio e Desfazer',
        description:
          'Clique em "Auto-Balancear" para distribuir automaticamente as matérias pendentes respeitando suas fixações, horários e teto de jubilamento.',
        tips: [
          'O prazo máximo nunca estica o plano: se der para formar antes respeitando as regras, forma antes!',
          'Use "Leve fim / Estágio ++" para aliviar os últimos períodos.',
          'Atualiza seu cenário na hora com botão "Desfazer" em 1 clique.',
        ],
        icon: <Sparkles className="w-4 h-4" />,
        demo: <AnimBalanceDemo />,
      },
      {
        badge: 'Planejamento · Troca de Visualização',
        title: 'Alterne para a Grade Horária Semanal a qualquer momento',
        description:
          'No topo desta tela você alterna em 1 clique entre o Fluxograma de Semestres (visão geral) e a Grade Horária Semanal (aulas na semana).',
        tips: [
          'Use a barra "Visualização: Fluxograma de Semestres | Grade Horária Semanal" sempre fixa no topo.',
          'Ou clique em "Ver Grade Horária →" no rodapé de qualquer período para abrir aquele semestre direto na semana.',
          'Na Grade Horária você troca turmas/professores, otimiza sem choques e exporta .ics!',
        ],
        icon: <CalendarDays className="w-4 h-4" />,
        demo: <AnimViewSwitchDemo />,
      },
    ],
  },
  schedule: {
    label: 'Guia · Grade Horária & Recursos Extras',
    slides: [
      {
        badge: 'Grade Horária · Semana & Otimizador',
        title: 'Troque turmas sem choques e exporte para sua agenda',
        description:
          'Aqui você enxerga a semana inteira de cada período, testa professores e encontra a combinação com menos dias ou janelas.',
        tips: [
          'Alterne entre períodos em 1 clique pelas abas no topo da Grade Horária.',
          'Clique em "Otimizar horários" na direita para gerar combinações automáticas sem conflitos.',
          'Use "Exportar .ics" para importar suas aulas no Google Calendar, Outlook ou Apple Calendar.',
        ],
        icon: <CalendarDays className="w-4 h-4" />,
        demo: <AnimScheduleDemo />,
      },
      {
        badge: 'Extras · Menu Lateral',
        title: 'Novo curso com IA, Mapa de Turmas e 4 Temas no Menu',
        description:
          'Abra "Menu · IA & Opções" no canto superior esquerdo sempre que quiser usar os recursos avançados do GradePro.',
        tips: [
          'Cadastrar qualquer curso: copie o Prompt Padrão p/ IA e cole o PDF/print de qualquer faculdade.',
          'Catálogo de Turmas: veja todas as turmas juntas (célula dividida) e cadastre novas arrastando na grade.',
          'Exporte o Dossiê p/ IA (.md) ou troque entre os temas Moderno, Acadêmico, Pastel e Botânico.',
        ],
        icon: <Wand2 className="w-4 h-4" />,
        demo: <AnimMenuPowerDemo />,
      },
    ],
  },
};

export const TutorialOverlayModal: React.FC = () => {
  const { activeTutorialContext, openTutorial, closeTutorial } = useAppState();
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    setSlideIdx(0);
  }, [activeTutorialContext]);

  const contextData = activeTutorialContext
    ? SLIDES_BY_CONTEXT[activeTutorialContext]
    : null;
  const slides = contextData?.slides ?? [];

  useEffect(() => {
    if (!activeTutorialContext || slides.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setSlideIdx((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setSlideIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Escape') {
        closeTutorial();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTutorialContext, slides.length, closeTutorial]);

  if (!activeTutorialContext || !contextData) return null;

  const slide = slides[slideIdx] ?? slides[0];
  const isFirst = slideIdx === 0;
  const isLast = slideIdx === slides.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={contextData.label}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-5"
    >
      <div className="w-full max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col rounded-none sm:rounded-2xl border-0 sm:border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
        {/* Top Bar: Current Page Context + Explicit Close X */}
        <div className="px-4 sm:px-5 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {/* Context switcher (always accessible on mobile & desktop!) */}
            <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-700 p-0.5 text-[11px] sm:text-[10px]">
              {(
                [
                  { id: 'flowchart', label: 'Progresso' },
                  { id: 'plan', label: 'Planejar' },
                  { id: 'schedule', label: 'Horários' },
                ] as { id: TutorialContext; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => openTutorial(tab.id)}
                  className={`px-2.5 sm:px-2 py-1 sm:py-0.5 rounded-md font-semibold cursor-pointer transition-colors ${
                    activeTutorialContext === tab.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-xs font-semibold">
              {slide.icon}
              {slide.badge}
            </span>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              {slideIdx + 1}/{slides.length}
            </span>

            <button
              type="button"
              onClick={closeTutorial}
              title="Fechar tutorial"
              aria-label="Fechar tutorial"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-200/80 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Fechar</span>
            </button>
          </div>
        </div>

        {/* Animated Stage + Text Content */}
        <div className="overflow-y-auto overflow-x-hidden flex-1">
          <div className="px-3.5 sm:px-5 py-5 sm:py-7 bg-zinc-50 dark:bg-zinc-950/70 border-b border-zinc-200 dark:border-zinc-800 min-h-[190px] sm:min-h-[210px] flex items-center justify-center">
            {slide.demo}
          </div>

          <div className="p-4 sm:p-6 space-y-3.5 sm:space-y-4">
            <div className="space-y-1.5">
              <div className="sm:hidden inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                {slide.icon}
                {slide.badge}
              </div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                {slide.title}
              </h2>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {slide.description}
              </p>
            </div>

            <ul className="space-y-2">
              {slide.tips.map((tip, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-xs sm:text-[13px] text-zinc-700 dark:text-zinc-200 leading-snug"
                >
                  <span className="w-5 h-5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Footer (thumb-friendly sticky controls on mobile) */}
        <div className="px-4 sm:px-5 py-3 pb-safe border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 shrink-0">
          <div className="flex items-center justify-center sm:justify-start gap-1.5">
            {slides.map((s, i) => (
              <button
                key={s.title}
                type="button"
                onClick={() => setSlideIdx(i)}
                aria-label={`Ir para dica ${i + 1}`}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  i === slideIdx
                    ? 'w-7 bg-indigo-600 dark:bg-indigo-400'
                    : 'w-2 bg-zinc-300 dark:bg-zinc-700 hover:bg-zinc-400'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl text-xs font-medium border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Anterior
              </button>
            )}

            {!isLast ? (
              <button
                type="button"
                onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer"
              >
                Próxima dica
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={closeTutorial}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-5 py-2.5 sm:py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Entendi!
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
