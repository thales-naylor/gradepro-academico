import React, { useMemo, useState } from 'react';
import { Sparkles, Trash2, X } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { Course, CourseCategory, CourseStatus, DifficultyLevel } from '../../types';
import { matchesSearch } from '../../utils/searchUtils';
import { StarRating } from '../common/StarRating';

interface CourseEditorModalProps {
  course: Course | null; // null => create new course
  onClose: () => void;
}

export const CourseEditorModal: React.FC<CourseEditorModalProps> = ({ course, onClose }) => {
  const { state, addCourse, updateCourse, deleteCourse } = useAppState();
  const isNew = course === null;

  const [code, setCode] = useState(course?.code ?? '');
  const [name, setName] = useState(course?.name ?? '');
  const [recommendedPeriod, setRecommendedPeriod] = useState(course?.recommendedPeriod ?? 1);
  const [theory, setTheory] = useState(course?.credits.theory ?? 4);
  const [practice, setPractice] = useState(course?.credits.practice ?? 0);
  const [totalOverride, setTotalOverride] = useState<number | null>(
    course ? course.credits.total : null
  );
  const [category, setCategory] = useState<CourseCategory>(course?.category ?? 'obrigatoria');
  const [status, setStatus] = useState<CourseStatus>(course?.status ?? 'pendente');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(course?.difficulty ?? 3);
  const [minCreditsRequired, setMinCreditsRequired] = useState<string>(
    course?.minCreditsRequired ? String(course.minCreditsRequired) : ''
  );
  const [prerequisites, setPrerequisites] = useState<string[]>(course?.prerequisites ?? []);
  const [corequisites, setCorequisites] = useState<string[]>(course?.corequisites ?? []);
  const [equivalentCodesText, setEquivalentCodesText] = useState<string>(
    (course?.equivalentCodes ?? []).join(', ')
  );
  const [prereqSearch, setPrereqSearch] = useState('');
  const [error, setError] = useState('');

  const computedTotal = totalOverride ?? theory + practice;

  const candidateCourses = useMemo(() => {
    return state.courses
      .filter((c) => c.code !== course?.code)
      .filter((c) => matchesSearch(prereqSearch, c.code, c.name))
      .sort((a, b) => a.recommendedPeriod - b.recommendedPeriod || a.code.localeCompare(b.code));
  }, [state.courses, course?.code, prereqSearch]);

  const toggleRel = (targetCode: string, list: string[], setList: (next: string[]) => void) => {
    if (list.includes(targetCode)) {
      setList(list.filter((c) => c !== targetCode));
    } else {
      setList([...list, targetCode]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    const cleanName = name.trim();
    if (!cleanCode || !cleanName) {
      setError('Código e nome da disciplina são obrigatórios.');
      return;
    }

    const duplicate = state.courses.some(
      (c) => c.code === cleanCode && c.code !== course?.code
    );
    if (duplicate) {
      setError(`Já existe uma disciplina com o código ${cleanCode}.`);
      return;
    }

    const parsedEquivs = Array.from(
      new Set(
        equivalentCodesText
          .split(/[\s,;]+/)
          .map((s) => s.trim().toUpperCase())
          .filter((s) => s.length >= 3 && s !== cleanCode)
      )
    );
    const minCr = minCreditsRequired.trim() ? parseInt(minCreditsRequired, 10) : undefined;
    const payload: Course = {
      id: cleanCode,
      code: cleanCode,
      name: cleanName,
      recommendedPeriod: Math.max(1, Math.min(16, recommendedPeriod)),
      credits: {
        total: Math.max(0, computedTotal),
        theory: Math.max(0, theory),
        practice: Math.max(0, practice),
      },
      category,
      prerequisites: prerequisites.filter((p) => p !== cleanCode),
      corequisites: corequisites.filter((co) => co !== cleanCode),
      ...(parsedEquivs.length > 0 ? { equivalentCodes: parsedEquivs } : {}),
      minCreditsRequired: minCr && !Number.isNaN(minCr) && minCr > 0 ? minCr : undefined,
      status,
      difficulty,
      isElectiveSlot: cleanCode.startsWith('OPT-') ? true : false,
    };

    if (isNew) {
      addCourse(payload);
    } else {
      updateCourse(course.code, payload);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {isNew ? 'Nova Disciplina' : `Editar ${course.code}`}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {course?.isElectiveSlot
                ? 'Você pode concretizar este slot de optativa alterando o código e o nome real.'
                : 'Configure créditos, pré-requisitos, co-requisitos e período recomendado.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {course?.isElectiveSlot && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 flex items-start gap-2.5 text-xs text-indigo-800 dark:text-indigo-200">
              <Sparkles className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
              <div>
                <strong>Concretizar Optativa:</strong> substitua o código genérico (ex:{' '}
                <code className="font-mono">{course.code}</code>) pelo código oficial da matéria
                escolhida (ex: <code className="font-mono">MAT201</code>) e o nome real. Todas as
                referências na linha do tempo e turmas serão atualizadas automaticamente.
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Código
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="ex: MAT201"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm font-mono text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Nome da Disciplina
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ex: Aprendizado de Máquina"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Período (1–16)
              </label>
              <input
                type="number"
                min={1}
                max={16}
                value={recommendedPeriod}
                onChange={(e) => setRecommendedPeriod(Number(e.target.value) || 1)}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CourseCategory)}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              >
                <option value="obrigatoria">Obrigatória</option>
                <option value="restrita">Esc. Restrita</option>
                <option value="condicionada">Esc. Condicionada</option>
                <option value="livre">Esc. Livre</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CourseStatus)}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              >
                <option value="pendente">Pendente</option>
                <option value="cursando">Cursando</option>
                <option value="concluida">Concluída</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Créd. Mín. (opc.)
              </label>
              <input
                type="number"
                min={0}
                value={minCreditsRequired}
                onChange={(e) => setMinCreditsRequired(e.target.value)}
                placeholder="Ex: 120"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          {/* Difficulty Rating */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Peso de Dificuldade Geral (0.5 a 5 ★)
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Clique na metade esquerda (X.5) ou direita (X.0) da estrela. Turmas específicas podem sobrescrever este peso.
              </div>
            </div>
            <StarRating value={difficulty} onChange={setDifficulty} size="md" showLabel />
          </div>

          {/* Equivalent discipline codes (OR pool for class offers) */}
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Códigos equivalentes aceitos neste curso (opcional)
            </label>
            <input
              type="text"
              value={equivalentCodesText}
              onChange={(e) => setEquivalentCodesText(e.target.value)}
              placeholder="Ex: MAC125, MAA122 (separe por vírgula)"
              className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm font-mono text-zinc-900 dark:text-zinc-100"
            />
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              Turmas ofertadas com estes códigos entram automaticamente como opção de horário (OU) para esta disciplina.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Créd. Teóricos
              </label>
              <input
                type="number"
                min={0}
                value={theory}
                onChange={(e) => {
                  const v = Math.max(0, Number(e.target.value) || 0);
                  setTheory(v);
                  setTotalOverride(null);
                }}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Créd. Práticos
              </label>
              <input
                type="number"
                min={0}
                value={practice}
                onChange={(e) => {
                  const v = Math.max(0, Number(e.target.value) || 0);
                  setPractice(v);
                  setTotalOverride(null);
                }}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Total ({computedTotal}-{theory}-{practice})
              </label>
              <input
                type="number"
                min={0}
                value={computedTotal}
                onChange={(e) => setTotalOverride(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          {/* Prerequisites & Corequisites Picker */}
          <div className="border-t border-zinc-200 dark:border-zinc-800 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Dependências (Pré-requisitos e Co-requisitos)
              </span>
              <input
                type="text"
                value={prereqSearch}
                onChange={(e) => setPrereqSearch(e.target.value)}
                placeholder="Filtrar matérias..."
                className="px-2.5 py-1 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div className="max-h-44 overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {candidateCourses.map((c) => {
                const isPre = prerequisites.includes(c.code);
                const isCo = corequisites.includes(c.code);
                return (
                  <div
                    key={c.code}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                        {c.code}
                      </span>{' '}
                      <span className="text-zinc-500 dark:text-zinc-400">
                        — {c.name} ({c.recommendedPeriod}º)
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleRel(c.code, prerequisites, setPrerequisites)}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                          isPre
                            ? 'bg-amber-500 text-white'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                        }`}
                      >
                        Pré-req
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleRel(c.code, corequisites, setCorequisites)}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                          isCo
                            ? 'bg-indigo-600 text-white'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                        }`}
                      >
                        Co-req
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-zinc-200 dark:border-zinc-800">
            {!isNew ? (
              <button
                type="button"
                onClick={() => {
                  deleteCourse(course.code);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir Disciplina
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer"
              >
                {isNew ? 'Criar Disciplina' : 'Salvar Alterações'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
