import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  GitPullRequest,
  GraduationCap,
  Mail,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { CourseCatalog } from '../../types';
import {
  generateNewCourseAiPrompt,
  parseBatchCatalogImport,
} from '../../utils/aiExportImport';
import { buildCourseSubmissionPackage } from '../../utils/courseSubmission';
import { matchesSearch } from '../../utils/searchUtils';

interface CourseCatalogModalProps {
  onClose: () => void;
  initialCreateMode?: boolean;
}

export const CourseCatalogModal: React.FC<CourseCatalogModalProps> = ({
  onClose,
  initialCreateMode = false,
}) => {
  const {
    state,
    catalogs,
    loadingCatalogId,
    activeCatalog,
    switchCatalog,
    createCourseCatalog,
    removeCustomCatalog,
    openContactModal,
    pushToast,
  } = useAppState();

  const [showCreateForm, setShowCreateForm] = useState(initialCreateMode);
  const [publishCatalogId, setPublishCatalogId] = useState<string | null>(null);
  const [courseSearch, setCourseSearch] = useState('');
  const [institutionFilter, setInstitutionFilter] = useState<string>('all');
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

  const institutions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of catalogs) {
      const key = (c.institution || 'Outra').trim();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [catalogs]);

  const filteredCatalogs = useMemo(() => {
    return catalogs.filter((cat) => {
      if (institutionFilter !== 'all' && cat.institution !== institutionFilter) return false;
      return matchesSearch(courseSearch, cat.name, cat.institution, cat.shortName);
    });
  }, [catalogs, institutionFilter, courseSearch]);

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

  const getSubmissionPackageForCatalog = (cat: CourseCatalog) => {
    const isActive = cat.id === activeCatalog.id;
    return buildCourseSubmissionPackage({
      catalog: cat,
      courses: isActive ? state.courses : cat.courses,
      classOffers: isActive ? state.classOffers : cat.classOffers,
      termLabel: isActive ? state.settings.currentSemesterLabel : cat.defaultSettings?.currentSemesterLabel,
      maxCreditsLimit: isActive ? state.settings.maxCreditsLimit : cat.defaultSettings?.maxCreditsLimit,
      isUpdate: Boolean(cat.isBuiltIn),
    });
  };

  const handleDownloadCourseJson = (cat: CourseCatalog) => {
    const pkg = getSubmissionPackageForCatalog(cat);
    const blob = new Blob([pkg.jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = pkg.fileName;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({
      title: 'JSON do curso baixado!',
      description: `Arquivo ${pkg.fileName} pronto para anexar na issue do GitHub ou rodar npm run register-course.`,
      tone: 'success',
    });
  };

  const handleSubmitCourseToGitHub = async (cat: CourseCatalog) => {
    const pkg = getSubmissionPackageForCatalog(cat);
    let copied = false;
    try {
      await navigator.clipboard.writeText(pkg.clipboardJsonText);
      copied = true;
    } catch {
      copied = false;
    }

    window.open(pkg.issueUrl, '_blank', 'noopener,noreferrer');

    pushToast({
      title: pkg.jsonEmbeddedInUrl
        ? 'Pedido aberto no GitHub!'
        : copied
          ? 'JSON copiado e pedido aberto no GitHub!'
          : 'Pedido aberto no GitHub!',
      description: pkg.jsonEmbeddedInUrl
        ? 'Basta clicar em "Submit new issue". O admin poderá aprovar comentando /approve.'
        : copied
          ? 'Como o curso é grande, o JSON foi copiado: cole com Ctrl+V no bloco json da issue (ou arraste o .json baixado).'
          : 'Clique em "Baixar .json" e arraste o arquivo para a issue aberta no GitHub.',
      tone: 'info',
    });
  };

  const handleCopyCourseJson = async (cat: CourseCatalog) => {
    const pkg = getSubmissionPackageForCatalog(cat);
    try {
      await navigator.clipboard.writeText(pkg.jsonText);
      pushToast({
        title: 'JSON do curso copiado!',
        description: `${pkg.stats.mandatoryCount} obrigatórias, ${pkg.stats.electiveCatalogCount} optativas e ${pkg.stats.offersCount} turmas.`,
        tone: 'success',
      });
    } catch {
      pushToast({
        title: 'Não foi possível copiar automaticamente',
        description: 'Use o botão "Baixar .json" ao lado.',
        tone: 'warning',
      });
    }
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
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full max-w-2xl h-[100dvh] sm:h-auto sm:max-h-[90vh] flex flex-col rounded-none sm:rounded-2xl border-0 sm:border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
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

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {!showCreateForm ? (
            <>
              {/* Search & Institution Pills (scales cleanly as more courses are added) */}
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={courseSearch}
                    onChange={(e) => setCourseSearch(e.target.value)}
                    placeholder="Buscar curso ou universidade..."
                    className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>

                {institutions.length >= 2 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    <button
                      type="button"
                      onClick={() => setInstitutionFilter('all')}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                        institutionFilter === 'all'
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-indigo-400'
                      }`}
                    >
                      Todas ({catalogs.length})
                    </button>
                    {institutions.map(([inst, count]) => (
                      <button
                        key={inst}
                        type="button"
                        onClick={() => setInstitutionFilter(inst)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                          institutionFilter === inst
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-indigo-400'
                        }`}
                      >
                        {inst} ({count})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Catalog List */}
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-0.5">
                {filteredCatalogs.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 py-6 px-3 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    Nenhum curso encontrado para "{courseSearch}".
                  </div>
                ) : (
                  filteredCatalogs.map((cat) => {
                  const isSelected = cat.id === activeCatalog.id;
                  const isPublishOpen = publishCatalogId === cat.id;
                  const pkg = isPublishOpen ? getSubmissionPackageForCatalog(cat) : null;
                  const courseCountDisplay = isSelected ? state.courses.length : cat.courses.length;
                  const offersCountDisplay = isSelected
                    ? state.classOffers.filter((o) => o.active !== false).length
                    : cat.classOffers.length;

                  return (
                    <div
                      key={cat.id}
                      className={`rounded-xl border transition-colors overflow-hidden ${
                        isSelected
                          ? 'border-indigo-500 bg-indigo-500/8'
                          : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                      }`}
                    >
                      <div className="p-3.5 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          disabled={loadingCatalogId !== null}
                          onClick={async () => {
                            if (!isSelected) await switchCatalog(cat.id);
                            onClose();
                          }}
                          className="flex-1 text-left cursor-pointer disabled:cursor-wait min-w-0"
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
                            {loadingCatalogId === cat.id
                              ? 'Baixando grade curricular…'
                              : cat.isStub
                                ? `${cat.totalPeriods} períodos${cat.totalCredits ? ` · ${cat.totalCredits} créd.` : ''} · Oficial (carrega ao abrir)`
                                : `${cat.totalPeriods} períodos · ${courseCountDisplay} disciplina(s) · ${offersCountDisplay} turma(s)${cat.isBuiltIn ? ' · Oficial (no site)' : ' · Salvo só neste navegador'}`}
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isSelected && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-medium">
                              <Check className="w-3 h-3" />
                              Ativo
                            </span>
                          )}
                          {!cat.isStub && (
                          <button
                            type="button"
                            onClick={() =>
                              setPublishCatalogId((prev) => (prev === cat.id ? null : cat.id))
                            }
                            title={
                              cat.isBuiltIn
                                ? 'Sugerir atualização deste curso no GitHub'
                                : 'Solicitar inclusão deste curso para todos no GitHub'
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                              isPublishOpen
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : !cat.isBuiltIn
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                            }`}
                          >
                            <GitPullRequest className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">
                              {cat.isBuiltIn ? 'Atualizar no GitHub' : 'Publicar no GitHub'}
                            </span>
                          </button>
                          )}
                          {!cat.isBuiltIn && (
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`Remover o curso "${cat.name}"?`)) {
                                  if (publishCatalogId === cat.id) setPublishCatalogId(null);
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

                      {isPublishOpen && pkg && (
                        <div className="px-3.5 pb-3.5 pt-2.5 border-t border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/60 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-300">
                            <span>
                              Pacote pronto:{' '}
                              <strong>{pkg.stats.mandatoryCount} obrigatória(s)</strong>
                              {pkg.stats.electiveCatalogCount > 0 && (
                                <>
                                  {' '}
                                  · <strong>{pkg.stats.electiveCatalogCount} optativa(s)</strong>
                                </>
                              )}{' '}
                              · <strong>{pkg.stats.offersCount} turma(s)</strong>
                            </span>
                            {!pkg.jsonEmbeddedInUrl && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-medium">
                                Curso grande: cole com Ctrl+V ou anexe o .json na issue
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSubmitCourseToGitHub(cat)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              {pkg.jsonEmbeddedInUrl
                                ? 'Abrir Pedido no GitHub'
                                : 'Copiar JSON e Abrir Pedido no GitHub'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadCourseJson(cat)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5 text-indigo-500" />
                              Baixar .json
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyCourseJson(cat)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              Copiar JSON
                            </button>
                          </div>

                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                            Qualquer pessoa pode abrir o pedido no GitHub. Um robô valida o JSON
                            automaticamente e o administrador pode aceitar comentando{' '}
                            <code className="font-mono px-1 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200">
                              /approve
                            </code>{' '}
                            (publica direto no site oficial após testes e build) ou recusar fechando
                            a issue.
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })
                )}
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(true)}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-indigo-500 hover:bg-indigo-500/5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-4 h-4 text-indigo-500" />
                  Cadastrar Novo Curso (com Prompt Padrão p/ IA ou em branco)
                </button>

                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/8 p-3 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="text-xs min-w-0">
                    <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                      Não encontrou seu curso ou prefere que a gente cadastre?
                    </div>
                    <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                      Envie o PDF ou prints da grade curricular por e-mail que a gente inclui pra você!
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      openContactModal('course_request');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer shrink-0"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Pedir por e-mail
                  </button>
                </div>
              </div>
            </>
          ) : (
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/8 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-zinc-700 dark:text-zinc-300">
                  Prefere não mexer com IA/JSON? Mande os arquivos da grade pra gente cadastrar!
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openContactModal('course_request');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shrink-0"
                >
                  <Mail className="w-3 h-3" />
                  Pedir curso por e-mail
                </button>
              </div>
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
