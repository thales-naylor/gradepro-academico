import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileUp,
  GraduationCap,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import {
  generateNewCourseAiPrompt,
  parseBatchCatalogImport,
} from '../../utils/aiExportImport';

interface CourseCatalogModalProps {
  onClose: () => void;
  initialCreateMode?: boolean;
}

export const CourseCatalogModal: React.FC<CourseCatalogModalProps> = ({
  onClose,
  initialCreateMode = false,
}) => {
  const {
    catalogs,
    activeCatalog,
    switchCatalog,
    createCourseCatalog,
    removeCustomCatalog,
    pushToast,
  } = useAppState();

  const [showCreateForm, setShowCreateForm] = useState(initialCreateMode);
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [totalPeriods, setTotalPeriods] = useState(8);
  const [optionalJson, setOptionalJson] = useState('');
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const aiPromptText = useMemo(
    () =>
      generateNewCourseAiPrompt({
        name: name.trim() || undefined,
        institution: institution.trim() || undefined,
        totalPeriods,
      }),
    [name, institution, totalPeriods]
  );

  // Live validation preview of pasted/uploaded JSON
  const liveJsonCheck = useMemo(() => {
    if (!optionalJson.trim()) return null;
    return parseBatchCatalogImport(optionalJson);
  }, [optionalJson]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(aiPromptText);
      setCopiedPrompt(true);
      pushToast({
        title: 'Prompt padrão copiado!',
        description:
          'Cole no ChatGPT, Gemini, Claude ou AGY junto com o PDF/print/texto da grade do seu curso.',
        tone: 'success',
      });
      window.setTimeout(() => setCopiedPrompt(false), 2600);
    } catch {
      setShowPromptPreview(true);
      pushToast({
        title: 'Não foi possível copiar automaticamente',
        description: 'Copie o texto do prompt aberto abaixo.',
        tone: 'warning',
      });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setOptionalJson(reader.result);
        setError('');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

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
      setError('Informe o nome do curso (ou cole o JSON gerado pela IA no Passo 3).');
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
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <GraduationCap className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Cursos Cadastrados (Qualquer Universidade)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Troque de curso ou importe a grade de qualquer faculdade usando o prompt padrão p/ IA.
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

        {/* Mode Switcher */}
        <div className="px-5 pt-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-2 bg-zinc-50/50 dark:bg-zinc-950/30">
          <button
            type="button"
            onClick={() => setShowCreateForm(false)}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              !showCreateForm
                ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            Meus Cursos ({catalogs.length})
          </button>
          <button
            type="button"
            onClick={() => setShowCreateForm(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              showCreateForm
                ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar Novo Curso (com IA ou Manual)
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {!showCreateForm ? (
            <>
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

              <button
                type="button"
                onClick={() => setShowCreateForm(true)}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-indigo-500 hover:bg-indigo-500/5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer transition-colors"
              >
                <Sparkles className="w-4 h-4 text-indigo-500" />
                Cadastrar Novo Curso (com Prompt Padrão p/ IA ou em branco)
              </button>
            </>
          ) : (
            <form onSubmit={handleCreate} className="space-y-4">
              {error && (
                <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {error}
                </div>
              )}

              {/* STEP 1: BASIC INFO */}
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-3">
                <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] flex items-center justify-center font-bold">
                    1
                  </span>
                  Dados básicos do curso
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-6">
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Nome do Curso
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ex: Ciência da Computação, Eng. Mecânica..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Instituição
                    </label>
                    <input
                      type="text"
                      value={institution}
                      onChange={(e) => setInstitution(e.target.value)}
                      placeholder="Ex: UFRJ, USP, UFMG..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Duração (períodos)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={16}
                      value={totalPeriods}
                      onChange={(e) => setTotalPeriods(Math.max(1, Number(e.target.value) || 8))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  O teto de jubilamento será calculado automaticamente como{' '}
                  <strong>{totalPeriods * 2} períodos</strong> (2× a duração, editável depois).
                </div>
              </div>

              {/* STEP 2: UNIVERSAL AI PROMPT */}
              <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/5 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] flex items-center justify-center font-bold">
                      2
                    </span>
                    Gere o JSON com qualquer IA (opcional — economiza horas!)
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyPrompt}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        copiedPrompt
                          ? 'bg-emerald-600 text-white'
                          : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs'
                      }`}
                    >
                      {copiedPrompt ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Prompt copiado!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar Prompt Padrão
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowPromptPreview((v) => !v)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 cursor-pointer"
                    >
                      {showPromptPreview ? 'Ocultar' : 'Ver prompt'}
                      {showPromptPreview ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <ol className="text-[11px] text-zinc-700 dark:text-zinc-300 space-y-1 pl-5 list-decimal leading-relaxed">
                  <li>
                    Clique em <strong>Copiar Prompt Padrão</strong> (ele já inclui o nome do curso e o formato exato esperado pelo GradePro).
                  </li>
                  <li>
                    Abra o <strong>ChatGPT, Gemini, Claude ou AGY</strong>, cole o prompt e anexe/cole <strong>qualquer fonte</strong> da sua faculdade: PDF da grade curricular, print ou texto do portal do aluno (SIGA, Júpiter, DAC, SIGAA, etc.), ou quadro de horários/turmas.
                  </li>
                  <li>
                    Copie o bloco <code className="font-mono">json</code> devolvido pela IA e cole no <strong>Passo 3</strong> abaixo.
                  </li>
                </ol>

                {showPromptPreview && (
                  <pre className="mt-2 max-h-52 overflow-auto rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">
                    {aiPromptText}
                  </pre>
                )}
              </div>

              {/* STEP 3: PASTE / UPLOAD JSON */}
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] flex items-center justify-center font-bold">
                      3
                    </span>
                    Cole o JSON gerado pela IA <span className="font-normal text-zinc-400">(ou deixe vazio para começar em branco)</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                  >
                    <FileUp className="w-3.5 h-3.5 text-indigo-500" />
                    Enviar .json
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json,text/plain"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </div>

                <textarea
                  rows={5}
                  value={optionalJson}
                  onChange={(e) => {
                    setOptionalJson(e.target.value);
                    setError('');
                  }}
                  placeholder='Cole aqui o JSON gerado pela IA (aceita { "courses": [...], "classOffers": [...] } ou { "subjects", "curriculum", "offers" })...'
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono text-zinc-900 dark:text-zinc-100"
                />

                {liveJsonCheck && (
                  liveJsonCheck.ok ? (
                    <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        JSON válido!{' '}
                        <strong>{liveJsonCheck.data.courses.length} disciplina(s)</strong> e{' '}
                        <strong>{liveJsonCheck.data.classOffers.length} turma(s)</strong> prontas
                        para importar.
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{liveJsonCheck.error}</span>
                    </div>
                  )
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {optionalJson.trim() ? 'Importar e Abrir Curso' : 'Criar Curso em Branco'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
