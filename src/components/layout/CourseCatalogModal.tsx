import React, { useEffect, useState } from 'react';
import { BookOpen, Check, GraduationCap, Plus, Trash2, Upload, X } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import { parseBatchCatalogImport } from '../../utils/aiExportImport';

interface CourseCatalogModalProps {
  onClose: () => void;
}

export const CourseCatalogModal: React.FC<CourseCatalogModalProps> = ({ onClose }) => {
  const {
    catalogs,
    activeCatalog,
    switchCatalog,
    createCourseCatalog,
    removeCustomCatalog,
  } = useAppState();

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('UFRJ');
  const [totalPeriods, setTotalPeriods] = useState(10);
  const [optionalJson, setOptionalJson] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (optionalJson.trim()) {
      const parsed = parseBatchCatalogImport(optionalJson);
      if (!parsed.ok) {
        setError(parsed.error);
        return;
      }
      createCourseCatalog({
        name: name.trim() || parsed.data.name || 'Curso Importado',
        institution: institution.trim() || parsed.data.institution || 'Universidade',
        totalPeriods: parsed.data.totalPeriods ?? totalPeriods,
        courses: parsed.data.courses,
        classOffers: parsed.data.classOffers,
      });
      onClose();
      return;
    }

    if (!name.trim()) {
      setError('Informe o nome do curso.');
      return;
    }

    createCourseCatalog({
      name: name.trim(),
      institution: institution.trim() || 'Universidade',
      totalPeriods,
    });
    onClose();
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-4.5 h-4.5 text-indigo-500" />
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Cursos Cadastrados (Multi-Curso)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Cada curso salva seu progresso, estrelas e cenários separadamente.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Catalog List */}
          <div className="space-y-2">
            {catalogs.map((cat) => {
              const isSelected = cat.id === activeCatalog.id;
              return (
                <div
                  key={cat.id}
                  className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 transition-colors ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-500/8'
                      : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!isSelected) switchCatalog(cat.id);
                      onClose();
                    }}
                    className="flex-1 text-left cursor-pointer min-w-0"
                  >
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-indigo-500 shrink-0" />
                      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {cat.name}
                      </span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 shrink-0">
                        {cat.institution}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      {cat.totalPeriods} períodos · {cat.courses.length} disciplina(s) ·{' '}
                      {cat.classOffers.length} turma(s)
                      {cat.isBuiltIn ? ' · Catálogo padrão' : ' · Personalizado'}
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-medium">
                        <Check className="w-3 h-3" />
                        Ativo
                      </span>
                    )}
                    {!cat.isBuiltIn && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Remover o curso "${cat.name}"?`)) {
                            removeCustomCatalog(cat.id);
                          }
                        }}
                        title="Remover curso personalizado"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Toggle Create Form */}
          {!showCreateForm ? (
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-indigo-500 hover:bg-indigo-500/5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4 text-indigo-500" />
              Cadastrar Novo Curso (em branco ou via JSON do SIGA/IA)
            </button>
          ) : (
            <form
              onSubmit={handleCreate}
              className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                  Novo Curso
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>

              {error && (
                <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Nome do Curso
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Ciência da Computação"
                    className="w-full px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Instituição
                  </label>
                  <input
                    type="text"
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    placeholder="Ex: UFRJ"
                    className="w-full px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="w-36">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Total de Períodos
                </label>
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={totalPeriods}
                  onChange={(e) => setTotalPeriods(Number(e.target.value) || 8)}
                  className="w-full px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  <Upload className="w-3.5 h-3.5 text-indigo-500" />
                  Catálogo JSON inicial (opcional — gerado pelo AGY a partir do SIGA)
                </label>
                <textarea
                  rows={4}
                  value={optionalJson}
                  onChange={(e) => setOptionalJson(e.target.value)}
                  placeholder='Deixe vazio para começar em branco, ou cole aqui o JSON com { "courses": [...], "classOffers": [...] }'
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                >
                  Criar e Abrir Curso
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
