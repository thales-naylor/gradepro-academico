import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Lightbulb,
  Mail,
  Paperclip,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import {
  CC_CONTACT_EMAIL,
  type ContactModalMode,
  FORMSUBMIT_ENDPOINT,
  MAX_ATTACHMENT_BYTES,
  buildDefaultCourseRequestMessage,
  buildGmailComposeUrl,
  buildMailtoUrl,
  checkContactSpamLimit,
  recordContactSubmission,
  validateSenderEmail,
} from '../../utils/contactForm';

export const ContactModal: React.FC = () => {
  const { contactModalMode, closeContactModal, activeCatalog, pushToast } = useAppState();

  const [mode, setMode] = useState<ContactModalMode>('suggestion');
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [courseName, setCourseName] = useState('');
  const [institution, setInstitution] = useState('');
  const [suggestionTopic, setSuggestionTopic] = useState('Sugestão de melhoria');
  const [message, setMessage] = useState('');
  const [messageTouched, setMessageTouched] = useState(false);
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!contactModalMode) return;
    setMode(contactModalMode);
    setError('');
    setSubmitted(false);
    setMessageTouched(false);
    setAttachedFile(null);
    if (contactModalMode === 'course_request') {
      setMessage(buildDefaultCourseRequestMessage('', ''));
    } else {
      setMessage('');
    }
  }, [contactModalMode]);

  useEffect(() => {
    if (!contactModalMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeContactModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contactModalMode, closeContactModal]);

  const emailCheck = useMemo(() => validateSenderEmail(senderEmail), [senderEmail]);

  const handleModeChange = (nextMode: ContactModalMode) => {
    setMode(nextMode);
    setError('');
    setSubmitted(false);
    if (nextMode === 'course_request' && !messageTouched) {
      setMessage(buildDefaultCourseRequestMessage(courseName, institution));
    } else if (nextMode === 'suggestion' && !messageTouched) {
      setMessage('');
    }
  };

  const handleCourseFieldChange = (nextCourse: string, nextUni: string) => {
    setCourseName(nextCourse);
    setInstitution(nextUni);
    if (mode === 'course_request' && !messageTouched) {
      setMessage(buildDefaultCourseRequestMessage(nextCourse, nextUni));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setAttachedFile(null);
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError('O arquivo excede 5 MB. Comprima o PDF/print ou use "Abrir no meu Gmail" (até 25 MB).');
      e.target.value = '';
      setAttachedFile(null);
      return;
    }
    setError('');
    setAttachedFile(file);
  };

  const clearAttachment = () => {
    setAttachedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const computedSubject = useMemo(() => {
    if (mode === 'course_request') {
      const c = courseName.trim() || 'Novo Curso';
      const u = institution.trim() ? ` (${institution.trim()})` : '';
      return `[GradePro · Pedido de Curso] ${c}${u}`;
    }
    return `[GradePro · ${suggestionTopic}] (${activeCatalog.shortName})`;
  }, [mode, courseName, institution, suggestionTopic, activeCatalog.shortName]);

  const computedFullBody = useMemo(() => {
    const lines: string[] = [];
    if (senderName.trim()) lines.push(`Nome: ${senderName.trim()}`);
    if (senderEmail.trim()) lines.push(`E-mail de resposta: ${senderEmail.trim()}`);
    if (mode === 'course_request') {
      if (courseName.trim()) lines.push(`Curso solicitado: ${courseName.trim()}`);
      if (institution.trim()) lines.push(`Universidade: ${institution.trim()}`);
    } else {
      lines.push(`Tipo: ${suggestionTopic}`);
      lines.push(`Curso atual no site: ${activeCatalog.shortName}`);
    }
    lines.push('', message.trim());
    return lines.join('\n');
  }, [
    senderName,
    senderEmail,
    mode,
    courseName,
    institution,
    suggestionTopic,
    activeCatalog.shortName,
    message,
  ]);

  if (!contactModalMode) return null;

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    setError('');

    // Honeypot triggered => silently block bots
    if (honeypot.trim()) {
      e.preventDefault();
      return;
    }

    if (!emailCheck.valid) {
      e.preventDefault();
      setError(emailCheck.error ?? 'Informe um e-mail válido.');
      return;
    }

    if (mode === 'course_request' && !courseName.trim()) {
      e.preventDefault();
      setError('Informe o nome do curso que você deseja adicionar.');
      return;
    }

    if (message.trim().length < 8) {
      e.preventDefault();
      setError('Escreva uma mensagem um pouco mais detalhada (mínimo 8 caracteres).');
      return;
    }

    const spamCheck = checkContactSpamLimit(emailCheck.normalized);
    if (!spamCheck.allowed) {
      e.preventDefault();
      setError(spamCheck.reason ?? 'Limite anti-spam temporário atingido.');
      return;
    }

    // Allow native multipart POST to FormSubmit in a new tab so reCAPTCHA + file uploads work reliably
    recordContactSubmission(emailCheck.normalized);
    setSubmitted(true);
    pushToast({
      title: 'Confirme o Captcha na aba aberta!',
      description: 'Assim que concluir a verificação rápida, seu e-mail vai direto pra equipe.',
      tone: 'success',
    });
  };

  const gmailUrl = buildGmailComposeUrl({
    subject: computedSubject,
    body: computedFullBody,
  });
  const mailtoUrl = buildMailtoUrl({
    subject: computedSubject,
    body: computedFullBody,
  });

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) closeContactModal();
      }}
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full max-w-xl h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col rounded-none sm:rounded-2xl border-0 sm:border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                Fale Conosco · Sugestões &amp; Novos Cursos
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Vai direto pro nosso e-mail com cópia pra equipe e respondemos no seu e-mail.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeContactModal}
            aria-label="Fechar"
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form (native multipart POST for FormSubmit file uploads + reCAPTCHA) */}
        <form
          action={FORMSUBMIT_ENDPOINT}
          method="POST"
          encType="multipart/form-data"
          target="_blank"
          onSubmit={handleFormSubmit}
          className="flex flex-col flex-1 min-h-0"
        >
          {/* FormSubmit hidden configuration fields */}
          <input type="hidden" name="_cc" value={CC_CONTACT_EMAIL} />
          <input type="hidden" name="_subject" value={computedSubject} />
          <input type="hidden" name="_replyto" value={emailCheck.normalized} />
          <input type="hidden" name="_template" value="table" />
          <input type="hidden" name="_captcha" value="true" />
          <input
            type="hidden"
            name="Tipo_de_Contato"
            value={mode === 'course_request' ? 'Pedido de Inclusão de Curso' : suggestionTopic}
          />
          <input type="hidden" name="Curso_Ativo_No_App" value={activeCatalog.shortName} />
          {/* Invisible honeypot field to trap spam bots */}
          <input
            type="text"
            name="_honey"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
          />

          <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 flex-1">
            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950">
              <button
                type="button"
                onClick={() => handleModeChange('suggestion')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  mode === 'suggestion'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-white/70 dark:hover:bg-zinc-800'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                Sugestão / Bug
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('course_request')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  mode === 'course_request'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-white/70 dark:hover:bg-zinc-800'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5" />
                Pedir Novo Curso
              </button>
            </div>

            {error && (
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/35 px-3 py-2 text-xs text-rose-600 dark:text-rose-400 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {submitted && (
              <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                <div>
                  <strong>Formulário enviado!</strong> Conclua a verificação anti-robô na nova aba
                  aberta para finalizar a entrega. Se preferir, você também pode enviar direto pelo{' '}
                  <a
                    href={gmailUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-semibold"
                  >
                    Gmail Web
                  </a>
                  .
                </div>
              </div>
            )}

            {/* Sender Identity */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Seu nome <span className="font-normal text-zinc-400">(opcional)</span>
                </label>
                <input
                  type="text"
                  name="Nome"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="Ex.: Maria Clara"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="flex items-center justify-between text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  <span>Seu e-mail *</span>
                  {senderEmail.trim().length > 0 &&
                    (emailCheck.valid ? (
                      <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                        ✓ válido
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium text-rose-500">inválido</span>
                    ))}
                </label>
                <input
                  type="email"
                  name="Email_Remetente"
                  required
                  value={senderEmail}
                  onChange={(e) => {
                    setSenderEmail(e.target.value);
                    setError('');
                  }}
                  placeholder="seuemail@universidade.br"
                  className={`w-full px-3 py-2 rounded-lg border bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100 ${
                    senderEmail.trim().length > 0
                      ? emailCheck.valid
                        ? 'border-emerald-500/60'
                        : 'border-rose-500/60'
                      : 'border-zinc-300 dark:border-zinc-700'
                  }`}
                />
              </div>
            </div>

            {/* Mode-Specific Fields */}
            {mode === 'course_request' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Nome do curso *
                  </label>
                  <input
                    type="text"
                    name="Curso_Solicitado"
                    required
                    value={courseName}
                    onChange={(e) => handleCourseFieldChange(e.target.value, institution)}
                    placeholder="Ex.: Medicina Veterinária, Direito..."
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Universidade / Instituição
                  </label>
                  <input
                    type="text"
                    name="Universidade"
                    value={institution}
                    onChange={(e) => handleCourseFieldChange(courseName, e.target.value)}
                    placeholder="Ex.: UFRJ, UFF, USP, UFMG..."
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Assunto
                </label>
                <select
                  value={suggestionTopic}
                  onChange={(e) => setSuggestionTopic(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                >
                  <option value="Sugestão de melhoria">Sugestão de melhoria</option>
                  <option value="Reportar erro / bug">Reportar erro / bug</option>
                  <option value="Correção de pré-requisito / horário">
                    Correção de pré-requisito ou horário
                  </option>
                  <option value="Outro assunto">Outro assunto</option>
                </select>
              </div>
            )}

            {/* Message */}
            <div>
              <label className="flex items-center justify-between text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                <span>Mensagem *</span>
                {mode === 'course_request' && (
                  <span className="font-normal text-zinc-400">pré-preenchida — pode editar</span>
                )}
              </label>
              <textarea
                name="Mensagem"
                required
                rows={4}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  setMessageTouched(true);
                  setError('');
                }}
                placeholder={
                  mode === 'course_request'
                    ? 'Informe detalhes do curso, turno ou link da grade oficial...'
                    : 'Conte sua ideia, sugestão de melhoria ou bug encontrado...'
                }
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100 leading-relaxed"
              />
            </div>

            {/* File Attachment */}
            <div className="rounded-xl border border-dashed border-indigo-500/45 bg-indigo-500/5 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-zinc-700 dark:text-zinc-200">
                  <div className="font-semibold flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    {mode === 'course_request'
                      ? 'Anexar grade curricular / quadro de horários'
                      : 'Anexar print ou arquivo (opcional)'}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    PDF, imagem (print), JSON ou texto · até 5 MB
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-indigo-500/40 bg-white dark:bg-zinc-900 hover:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 cursor-pointer shrink-0"
                >
                  {attachedFile ? 'Trocar arquivo' : 'Escolher arquivo'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  name="attachment"
                  accept=".pdf,image/*,.json,.txt,.csv,.doc,.docx,.xlsx"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>

              {attachedFile && (
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/35 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  <span className="truncate max-w-[260px]">{attachedFile.name}</span>
                  <span className="text-[10px] opacity-75">
                    ({Math.max(1, Math.round(attachedFile.size / 1024))} KB)
                  </span>
                  <button
                    type="button"
                    onClick={clearAttachment}
                    aria-label="Remover anexo"
                    className="hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            {/* Anti-spam Notice */}
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                Proteção anti-spam: validação de e-mail, limite por remetente e verificação rápida.
              </span>
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="px-4 sm:px-5 py-3 pb-safe border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <a
                href={gmailUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-2 sm:py-1.5 rounded-lg text-[11px] font-semibold border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200"
              >
                <ExternalLink className="w-3 h-3" />
                Abrir no Gmail
              </a>
              <a
                href={mailtoUrl}
                className="text-[11px] text-zinc-500 hover:text-indigo-500 underline hidden sm:inline"
              >
                Outro app
              </a>
            </div>

            <button
              type="submit"
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-5 py-2.5 sm:py-2 rounded-xl sm:rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              {mode === 'course_request' ? 'Enviar Pedido' : 'Enviar Mensagem'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
