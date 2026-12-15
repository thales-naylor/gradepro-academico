import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  Sparkles,
  Star,
  Upload,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';

export type AiHubTab = 'dossier' | 'import_plan' | 'difficulties' | 'batch_import';

interface AiHubModalProps {
  onClose: () => void;
  initialTab?: AiHubTab;
}

const BATCH_TEMPLATE_EXAMPLE = `{
  "courses": [
    {
      "code": "ICP121",
      "name": "Computação I",
      "recommendedPeriod": 1,
      "credits": [4, 4, 0],
      "category": "obrigatoria",
      "prerequisites": [],
      "difficulty": 2.5
    }
  ],
  "classOffers": [
    {
      "courseCode": "ICP121",
      "name": "Turma A",
      "professor": "Prof. Silva",
      "difficultyOverride": 2.0,
      "schedule": "TER 10-12, QUI 10-12"
    }
  ]
}`;

const DIFFICULTIES_EXAMPLE = `{
  "format": "gradepro-difficulties",
  "difficulties": {
    "MAT101": 4.5,
    "EST201": 3.0,
    "FIS102": 5.0
  },
  "offerDifficulties": {
    "turma-mat101-t1": 4.0
  }
}`;

export const AiHubModal: React.FC<AiHubModalProps> = ({
  onClose,
  initialTab = 'dossier',
}) => {
  const {
    getAiDossierText,
    exportAiDossierFile,
    copyAiDossierToClipboard,
    getDifficultyPromptText,
    copyDifficultyPromptToClipboard,
    importAiPlan,
    importDifficulties,
    importBatchIntoCurrentCourse,
  } = useAppState();

  const [tab, setTab] = useState<AiHubTab>(initialTab);
  const [copied, setCopied] = useState(false);
  const [copiedDiffPrompt, setCopiedDiffPrompt] = useState(false);
  const [planJson, setPlanJson] = useState('');
  const [diffJson, setDiffJson] = useState('');
  const [batchJson, setBatchJson] = useState('');
  const [feedback, setFeedback] = useState<{
    tone: 'error' | 'success';
    text: string;
    warnings?: string[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dossierText = useMemo(() => getAiDossierText(), [getAiDossierText]);
  const difficultyPromptText = useMemo(
    () => getDifficultyPromptText(),
    [getDifficultyPromptText]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyDossier = async () => {
    const ok = await copyAiDossierToClipboard();
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleCopyDiffPrompt = async () => {
    const ok = await copyDifficultyPromptToClipboard();
    if (ok) {
      setCopiedDiffPrompt(true);
      window.setTimeout(() => setCopiedDiffPrompt(false), 2000);
    }
  };

  const handleImportPlanSubmit = () => {
    setFeedback(null);
    const res = importAiPlan(planJson);
    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error ?? 'Erro ao importar plano.' });
      return;
    }
    setFeedback({
      tone: 'success',
      text: 'Plano da IA importado como novo cenário no Planejador!',
      warnings: res.warnings,
    });
    if (!res.warnings || res.warnings.length === 0) {
      onClose();
    }
  };

  const handleImportDifficultiesSubmit = () => {
    setFeedback(null);
    const res = importDifficulties(diffJson);
    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error ?? 'Erro ao importar dificuldades.' });
      return;
    }
    setFeedback({
      tone: 'success',
      text: `Dificuldades aplicadas: ${res.coursesUpdated ?? 0} disciplina(s) e ${res.offersUpdated ?? 0} turma(s).`,
      warnings: res.warnings,
    });
  };

  const handleBatchImportSubmit = () => {
    setFeedback(null);
    const res = importBatchIntoCurrentCourse(batchJson);
    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error ?? 'Erro na importação em lote.' });
      return;
    }
    setFeedback({
      tone: 'success',
      text: `Importação concluída (${res.coursesAdded ?? 0} nova(s) matéria(s), ${res.offersAdded ?? 0} nova(s) turma(s)).`,
      warnings: res.warnings,
    });
  };

  const handleLoadJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (tab === 'import_plan') setPlanJson(reader.result);
        if (tab === 'difficulties') setDiffJson(reader.result);
        if (tab === 'batch_import') setBatchJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[88vh] flex flex-col rounded-none sm:rounded-2xl border-0 sm:border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4.5 h-4.5 text-indigo-500" />
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Central de IA & Importação em Lote
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Exporte dossiê para AGY/Gemini, importe grades, calibre dificuldades ★ ou importe matérias/turmas em lote.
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

        {/* Sub-tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60">
          <button
            type="button"
            onClick={() => {
              setTab('dossier');
              setFeedback(null);
            }}
            className={`py-2.5 px-2 text-xs font-medium border-b-2 flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'dossier'
                ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-zinc-900'
                : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Dossiê (.md)
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('import_plan');
              setFeedback(null);
            }}
            className={`py-2.5 px-2 text-xs font-medium border-b-2 flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'import_plan'
                ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-zinc-900'
                : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Plano IA
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('difficulties');
              setFeedback(null);
            }}
            className={`py-2.5 px-2 text-xs font-medium border-b-2 flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'difficulties'
                ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-zinc-900'
                : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <Star className="w-3.5 h-3.5" />
            Dificuldades ★
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('batch_import');
              setFeedback(null);
            }}
            className={`py-2.5 px-2 text-xs font-medium border-b-2 flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'batch_import'
                ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-zinc-900'
                : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <FileJson className="w-3.5 h-3.5" />
            Importar em Lote
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json,.txt"
          onChange={handleLoadJsonFile}
          className="hidden"
        />

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {feedback && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
                feedback.tone === 'error'
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <div className="font-medium">{feedback.text}</div>
              {feedback.warnings && feedback.warnings.length > 0 && (
                <ul className="list-disc pl-4 text-[11px] opacity-90">
                  {feedback.warnings.slice(0, 6).map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* TAB 1: EXPORT DOSSIER */}
          {tab === 'dossier' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Inclui concluídas, cursando, pendentes (com pré-requisitos e ★), turmas/professores, bloqueios e o formato JSON para a IA responder.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyDossier}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copiado!' : 'Copiar para IA'}
                  </button>
                  <button
                    type="button"
                    onClick={exportAiDossierFile}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Baixar .md
                  </button>
                </div>
              </div>

              <pre className="max-h-96 overflow-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3.5 text-[11px] font-mono text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed">
                {dossierText}
              </pre>
            </div>
          )}

          {/* TAB 2: IMPORT AI PLAN */}
          {tab === 'import_plan' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Cole o bloco JSON gerado pelo AGY/Gemini (pode incluir <code className="font-mono">```json</code>). Ele vira um <strong>novo cenário</strong> sem apagar os atuais.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Carregar .json
                </button>
              </div>

              <textarea
                rows={11}
                value={planJson}
                onChange={(e) => setPlanJson(e.target.value)}
                placeholder='{ "format": "gradepro-ai-plan", "scenarioName": "Plano Gemini", "semesters": [...] }'
                className="w-full px-3 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono text-zinc-900 dark:text-zinc-100"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!planJson.trim()}
                  onClick={handleImportPlanSubmit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Importar como Novo Cenário
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: CALIBRATE / IMPORT DIFFICULTIES VIA AI */}
          {tab === 'difficulties' && (
            <div className="space-y-3.5">
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                    Passo 1: Peça para o AGY ou Gemini estimar as dificuldades (0.5 a 5.0 ★)
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyDiffPrompt}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                  >
                    {copiedDiffPrompt ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedDiffPrompt ? 'Prompt Copiado!' : 'Copiar Prompt p/ IA'}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                  Você pode colar junto comentários de veteranos ou avaliações de professores — o prompt já envia todas as {difficultyPromptText.split('\n').filter((l) => l.startsWith('- `')).length} entradas do seu curso e pede o JSON pronto abaixo.
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Passo 2: Cole ou carregue o JSON de dificuldades retornado
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDiffJson(DIFFICULTIES_EXAMPLE)}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      Ver Exemplo
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Carregar .json
                    </button>
                  </div>
                </div>

                <textarea
                  rows={8}
                  value={diffJson}
                  onChange={(e) => setDiffJson(e.target.value)}
                  placeholder={DIFFICULTIES_EXAMPLE}
                  className="w-full px-3 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono text-zinc-900 dark:text-zinc-100"
                />

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!diffJson.trim()}
                    onClick={handleImportDifficultiesSubmit}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white cursor-pointer"
                  >
                    <Star className="w-3.5 h-3.5" />
                    Aplicar Dificuldades ★
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: BATCH IMPORT COURSES & OFFERS */}
          {tab === 'batch_import' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Adicione ou atualize várias disciplinas e turmas de uma vez no curso ativo. Aceita horários em texto simples (<code className="font-mono">"schedule": "TER 10-12, QUI 10-12"</code>).
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBatchJson(BATCH_TEMPLATE_EXAMPLE)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                  >
                    Ver Exemplo
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Carregar .json
                  </button>
                </div>
              </div>

              <textarea
                rows={11}
                value={batchJson}
                onChange={(e) => setBatchJson(e.target.value)}
                placeholder={BATCH_TEMPLATE_EXAMPLE}
                className="w-full px-3 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono text-zinc-900 dark:text-zinc-100"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!batchJson.trim()}
                  onClick={handleBatchImportSubmit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Importar no Curso Atual
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
