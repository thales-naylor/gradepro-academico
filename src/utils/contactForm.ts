export type ContactModalMode = 'suggestion' | 'course_request';

export const PRIMARY_CONTACT_EMAIL = 'naylor.thales@gmail.com';
export const CC_CONTACT_EMAIL = 'luizfernandodelbosco@gmail.com';
export const FORMSUBMIT_ENDPOINT = `https://formsubmit.co/${PRIMARY_CONTACT_EMAIL}`;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB

const RATE_LIMIT_STORAGE_KEY = 'gradepro:contact-rate-limit:v1';
const COOLDOWN_MS = 3 * 60 * 1000; // 3 minutes between sends
const WINDOW_24H_MS = 24 * 60 * 60 * 1000;
const MAX_SENDS_PER_24H = 5;

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  '10minutemail.com',
  '10minutemail.net',
  'dispostable.com',
  'fakeinbox.com',
  'guerrillamail.com',
  'guerrillamail.net',
  'maildrop.cc',
  'mailinator.com',
  'mohmal.com',
  'sharklasers.com',
  'temp-mail.org',
  'tempmail.com',
  'tempmailo.com',
  'throwawaymail.com',
  'trashmail.com',
  'yopmail.com',
]);

export interface EmailValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function validateSenderEmail(raw: string): EmailValidationResult {
  const normalized = String(raw ?? '').trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized, error: 'Informe um e-mail válido para podermos responder.' };
  }
  if (normalized.length > 254 || /\s/.test(normalized)) {
    return { valid: false, normalized, error: 'Formato de e-mail inválido.' };
  }

  const emailRegex = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
  if (!emailRegex.test(normalized)) {
    return { valid: false, normalized, error: 'Digite um endereço de e-mail válido (ex.: nome@gmail.com).' };
  }

  const domain = normalized.split('@')[1] ?? '';
  const tld = domain.split('.').pop() ?? '';
  if (tld.length < 2) {
    return { valid: false, normalized, error: 'Domínio de e-mail inválido.' };
  }
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    return {
      valid: false,
      normalized,
      error: 'E-mails temporários/descartáveis não são aceitos (anti-spam). Use seu e-mail pessoal ou institucional.',
    };
  }

  return { valid: true, normalized };
}

interface StoredSubmissionLog {
  timestamps: number[];
  bySender: Record<string, number[]>;
}

function loadSubmissionLog(): StoredSubmissionLog {
  try {
    const raw = localStorage.getItem(RATE_LIMIT_STORAGE_KEY);
    if (!raw) return { timestamps: [], bySender: {} };
    const parsed = JSON.parse(raw);
    return {
      timestamps: Array.isArray(parsed?.timestamps) ? parsed.timestamps : [],
      bySender: parsed?.bySender && typeof parsed.bySender === 'object' ? parsed.bySender : {},
    };
  } catch {
    return { timestamps: [], bySender: {} };
  }
}

function saveSubmissionLog(log: StoredSubmissionLog): void {
  try {
    localStorage.setItem(RATE_LIMIT_STORAGE_KEY, JSON.stringify(log));
  } catch {
    // Ignore storage quota errors
  }
}

export interface SpamCheckResult {
  allowed: boolean;
  reason?: string;
  waitSeconds?: number;
}

/**
 * Checks per-sender and per-browser rate limits to prevent accidental floods or spam loops.
 */
export function checkContactSpamLimit(
  senderEmail: string,
  nowMs: number = Date.now()
): SpamCheckResult {
  const normalized = senderEmail.trim().toLowerCase();
  const log = loadSubmissionLog();

  const recentGlobal = log.timestamps.filter((t) => nowMs - t < WINDOW_24H_MS);
  if (recentGlobal.length >= MAX_SENDS_PER_24H) {
    return {
      allowed: false,
      reason: `Limite anti-spam atingido (${MAX_SENDS_PER_24H} envios em 24h neste navegador). Se precisar, use o botão "Abrir no meu Gmail".`,
    };
  }

  const lastGlobal = recentGlobal[recentGlobal.length - 1];
  if (lastGlobal && nowMs - lastGlobal < COOLDOWN_MS) {
    const waitSeconds = Math.ceil((COOLDOWN_MS - (nowMs - lastGlobal)) / 1000);
    return {
      allowed: false,
      waitSeconds,
      reason: `Aguarde ${waitSeconds}s antes de enviar outra mensagem (proteção anti-spam).`,
    };
  }

  if (normalized) {
    const recentSender = (log.bySender[normalized] ?? []).filter((t) => nowMs - t < WINDOW_24H_MS);
    if (recentSender.length >= 3) {
      return {
        allowed: false,
        reason: `Este remetente já atingiu o limite diário de 3 envios automáticos. Use "Abrir no meu Gmail" se precisar complementar.`,
      };
    }
    const lastSender = recentSender[recentSender.length - 1];
    if (lastSender && nowMs - lastSender < COOLDOWN_MS) {
      const waitSeconds = Math.ceil((COOLDOWN_MS - (nowMs - lastSender)) / 1000);
      return {
        allowed: false,
        waitSeconds,
        reason: `Aguarde ${waitSeconds}s antes de enviar novamente com este e-mail.`,
      };
    }
  }

  return { allowed: true };
}

export function recordContactSubmission(senderEmail: string, nowMs: number = Date.now()): void {
  const normalized = senderEmail.trim().toLowerCase();
  const log = loadSubmissionLog();

  const recentGlobal = log.timestamps.filter((t) => nowMs - t < WINDOW_24H_MS);
  recentGlobal.push(nowMs);

  const nextBySender: Record<string, number[]> = {};
  for (const [email, list] of Object.entries(log.bySender)) {
    const kept = (Array.isArray(list) ? list : []).filter((t) => nowMs - t < WINDOW_24H_MS);
    if (kept.length > 0) nextBySender[email] = kept;
  }
  if (normalized) {
    nextBySender[normalized] = [...(nextBySender[normalized] ?? []), nowMs];
  }

  saveSubmissionLog({ timestamps: recentGlobal, bySender: nextBySender });
}

export function buildDefaultCourseRequestMessage(courseName: string, institution: string): string {
  const cleanCourse = courseName.trim() || '[Nome do curso]';
  const cleanUni = institution.trim() || '[Universidade]';
  return (
    `Olá! Gostaria de pedir a inclusão do curso ${cleanCourse} (${cleanUni}) no GradePro.\n\n` +
    `Seguem em anexo os arquivos da grade curricular (PDF/prints do fluxograma ou portal do aluno) e, se disponível, o quadro de horários das turmas.\n\n` +
    `Observações adicionais (opcional): `
  );
}

export function buildGmailComposeUrl(params: { subject: string; body: string }): string {
  const qs = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: PRIMARY_CONTACT_EMAIL,
    cc: CC_CONTACT_EMAIL,
    su: params.subject,
    body: params.body,
  });
  return `https://mail.google.com/mail/?${qs.toString()}`;
}

export function buildMailtoUrl(params: { subject: string; body: string }): string {
  const qs = new URLSearchParams({
    cc: CC_CONTACT_EMAIL,
    subject: params.subject,
    body: params.body,
  });
  return `mailto:${PRIMARY_CONTACT_EMAIL}?${qs.toString()}`;
}
