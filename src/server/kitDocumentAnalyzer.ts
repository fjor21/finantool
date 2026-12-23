import { GoogleGenAI } from '@google/genai';

export type KitDocumentType =
  | 'nota_simple'
  | 'contrato_arras'
  | 'oferta_hipotecaria'
  | 'fein'
  | 'escritura_gastos'
  | 'otro';

export interface KitDocumentFact {
  label: string;
  value: string;
  evidence: string;
}

export interface KitDocumentClause {
  title: string;
  plainExplanation: string;
}

export interface KitDocumentAnalysisResult {
  documentType: KitDocumentType;
  documentTypeLabel: string;
  documentSummary: string;
  extractedFacts: KitDocumentFact[];
  keyClauses: KitDocumentClause[];
  reviewChecklist: string[];
  missingOrUnclear: string[];
  legalBoundaryNotice: string;
  analyzedAt: string;
}

export interface KitDocumentAnalyzeInput {
  documentTypeHint?: KitDocumentType;
  fileName?: string;
  mimeType?: string;
  fileBase64?: string;
  pastedText?: string;
}

export type KitDocumentAnalyzeFn = (
  input: KitDocumentAnalyzeInput
) => Promise<KitDocumentAnalysisResult>;

export const KIT_DOCUMENT_ALLOWED_MIMES = new Set<string>([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
]);

export const KIT_DOCUMENT_MAX_BYTES = 4 * 1024 * 1024; // 4 MB decoded
export const KIT_DOCUMENT_MAX_TEXT_CHARS = 25000;
export const KIT_DOCUMENT_DEFAULT_DAILY_LIMIT = 10;
export const KIT_DOCUMENT_RATE_LIMIT_PER_MINUTE = 3;

export const KIT_DOCUMENT_LEGAL_NOTICE =
  'Aviso legal y metodológico: este análisis ha sido generado por IA únicamente a partir del contenido que has aportado. Distingue entre hechos literalmente presentes en el documento y orientación general de revisión. No constituye asesoramiento jurídico, fiscal, notarial ni hipotecario regulado; valida siempre arras, Nota Simple, FEIN y escrituras con un abogado inmobiliario o tu notario antes de firmar.';

const DOC_TYPE_LABELS: Record<KitDocumentType, string> = {
  nota_simple: 'Nota Simple Registral',
  contrato_arras: 'Contrato de Arras / Reserva',
  oferta_hipotecaria: 'Oferta Hipotecaria',
  fein: 'FEIN / FiAE',
  escritura_gastos: 'Borrador de Escritura / Provisión de Gastos',
  otro: 'Documento Inmobiliario',
};

export function normalizeDocumentType(raw: unknown): KitDocumentType {
  switch (raw) {
    case 'nota_simple':
    case 'contrato_arras':
    case 'oferta_hipotecaria':
    case 'fein':
    case 'escritura_gastos':
    case 'otro':
      return raw;
    default:
      return 'otro';
  }
}

export class KitDocumentValidationError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus = 400) {
    super(message);
    this.name = 'KitDocumentValidationError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export function validateAndNormalizeKitDocumentInput(
  rawBody: unknown
): KitDocumentAnalyzeInput {
  if (!rawBody || typeof rawBody !== 'object') {
    throw new KitDocumentValidationError(
      'INVALID_PAYLOAD',
      'El cuerpo de la solicitud no es válido.'
    );
  }
  const body = rawBody as Record<string, unknown>;
  if (body.consentAccepted !== true) {
    throw new KitDocumentValidationError(
      'KIT_DOCUMENT_CONSENT_REQUIRED',
      'Debes aceptar expresamente el consentimiento de tratamiento puntual y el aviso orientativo antes de analizar un documento.',
      403
    );
  }

  const documentTypeHint =
    typeof body.documentTypeHint === 'string'
      ? normalizeDocumentType(body.documentTypeHint)
      : undefined;

  const fileName =
    typeof body.fileName === 'string' && body.fileName.trim()
      ? body.fileName.trim().slice(0, 140)
      : undefined;

  const pastedText =
    typeof body.pastedText === 'string' ? body.pastedText.trim() : '';

  const rawBase64 =
    typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';
  const mimeType =
    typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';

  if (!pastedText && !rawBase64) {
    throw new KitDocumentValidationError(
      'EMPTY_DOCUMENT_INPUT',
      'Adjunta un archivo (PDF, imagen o TXT) o pega el texto del documento a analizar.'
    );
  }

  if (pastedText.length > KIT_DOCUMENT_MAX_TEXT_CHARS) {
    throw new KitDocumentValidationError(
      'DOCUMENT_TEXT_TOO_LONG',
      `El texto pegado supera el máximo permitido (${KIT_DOCUMENT_MAX_TEXT_CHARS.toLocaleString('es-ES')} caracteres).`
    );
  }

  let cleanBase64: string | undefined;
  let validMime: string | undefined;

  if (rawBase64) {
    if (!KIT_DOCUMENT_ALLOWED_MIMES.has(mimeType)) {
      throw new KitDocumentValidationError(
        'INVALID_DOCUMENT_MIME',
        'Formato no admitido. Usa PDF, JPG, PNG, WEBP o TXT.'
      );
    }
    const stripped = rawBase64.includes(',')
      ? rawBase64.split(',').pop() || ''
      : rawBase64;
    const normalizedB64 = stripped.replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(normalizedB64) || normalizedB64.length < 8) {
      throw new KitDocumentValidationError(
        'INVALID_DOCUMENT_BASE64',
        'El archivo adjunto no tiene una codificación válida.'
      );
    }
    const approxBytes = Math.floor((normalizedB64.length * 3) / 4);
    if (approxBytes > KIT_DOCUMENT_MAX_BYTES) {
      throw new KitDocumentValidationError(
        'DOCUMENT_FILE_TOO_LARGE',
        'El archivo supera el límite máximo de 4 MB.'
      );
    }
    cleanBase64 = normalizedB64;
    validMime = mimeType;
  }

  // If uploaded file is text/plain, decode safely into pastedText if pastedText is empty
  let finalText = pastedText || undefined;
  if (cleanBase64 && validMime === 'text/plain') {
    const decoded = Buffer.from(cleanBase64, 'base64').toString('utf8').trim();
    if (!decoded) {
      throw new KitDocumentValidationError(
        'EMPTY_DOCUMENT_INPUT',
        'El archivo de texto está vacío.'
      );
    }
    finalText = decoded.slice(0, KIT_DOCUMENT_MAX_TEXT_CHARS);
    cleanBase64 = undefined;
    validMime = undefined;
  }

  return {
    documentTypeHint,
    fileName,
    mimeType: validMime,
    fileBase64: cleanBase64,
    pastedText: finalText,
  };
}

const SYSTEM_INSTRUCTION = `Eres un analista documental inmobiliario de FinanTool especializado en compraventa de vivienda e hipotecas en España.

REGLAS ESTRICTAS DE RIGOR Y SEGURIDAD:
1. Analiza ÚNICAMENTE el texto o documento proporcionado en esta solicitud.
2. NUNCA inventes cifras, fechas, titulares, superficies, cargas, tipos de interés, comisiones ni cláusulas que no aparezcan explícitamente en el documento.
3. Si un dato clave habitual en este tipo de documento (p. ej., condición suspensiva de financiación en arras, cargas registrales en nota simple, TAE/comisiones en FEIN) NO aparece o es ilegible, inclúyelo explícitamente en "missingOrUnclear".
4. En cada elemento de "extractedFacts", cita una breve evidencia literal o referencia exacta del documento en "evidence".
5. Explica las cláusulas relevantes en español claro y neutral ("keyClauses").
6. Formula puntos concretos de comprobación práctica para revisar con notario, abogado o banco ("reviewChecklist").
7. No emitas dictamen legal vinculante ni prometas validez jurídica.
8. Devuelve exclusivamente JSON válido conforme al esquema solicitado.`;

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    documentType: {
      type: 'string',
      enum: [
        'nota_simple',
        'contrato_arras',
        'oferta_hipotecaria',
        'fein',
        'escritura_gastos',
        'otro',
      ],
    },
    documentSummary: { type: 'string' },
    extractedFacts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          value: { type: 'string' },
          evidence: { type: 'string' },
        },
        required: ['label', 'value', 'evidence'],
      },
    },
    keyClauses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          plainExplanation: { type: 'string' },
        },
        required: ['title', 'plainExplanation'],
      },
    },
    reviewChecklist: {
      type: 'array',
      items: { type: 'string' },
    },
    missingOrUnclear: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: [
    'documentType',
    'documentSummary',
    'extractedFacts',
    'keyClauses',
    'reviewChecklist',
    'missingOrUnclear',
  ],
};

function sanitizeAnalysisResult(
  raw: Record<string, unknown>,
  fallbackType?: KitDocumentType
): KitDocumentAnalysisResult {
  const docType = normalizeDocumentType(raw.documentType ?? fallbackType);

  const facts: KitDocumentFact[] = Array.isArray(raw.extractedFacts)
    ? raw.extractedFacts
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
        .slice(0, 20)
        .map((f) => ({
          label: String(f.label ?? '').trim().slice(0, 120),
          value: String(f.value ?? '').trim().slice(0, 260),
          evidence: String(f.evidence ?? '').trim().slice(0, 260),
        }))
        .filter((f) => f.label && f.value)
    : [];

  const clauses: KitDocumentClause[] = Array.isArray(raw.keyClauses)
    ? raw.keyClauses
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .slice(0, 15)
        .map((c) => ({
          title: String(c.title ?? '').trim().slice(0, 140),
          plainExplanation: String(c.plainExplanation ?? '').trim().slice(0, 500),
        }))
        .filter((c) => c.title && c.plainExplanation)
    : [];

  const reviewChecklist = Array.isArray(raw.reviewChecklist)
    ? raw.reviewChecklist
        .map((s) => String(s ?? '').trim().slice(0, 320))
        .filter(Boolean)
        .slice(0, 15)
    : [];

  const missingOrUnclear = Array.isArray(raw.missingOrUnclear)
    ? raw.missingOrUnclear
        .map((s) => String(s ?? '').trim().slice(0, 320))
        .filter(Boolean)
        .slice(0, 15)
    : [];

  const summary =
    typeof raw.documentSummary === 'string' && raw.documentSummary.trim()
      ? raw.documentSummary.trim().slice(0, 1200)
      : 'Documento recibido y analizado. Revisa los puntos extraídos y las verificaciones recomendadas.';

  return {
    documentType: docType,
    documentTypeLabel: DOC_TYPE_LABELS[docType],
    documentSummary: summary,
    extractedFacts: facts,
    keyClauses: clauses,
    reviewChecklist,
    missingOrUnclear,
    legalBoundaryNotice: KIT_DOCUMENT_LEGAL_NOTICE,
    analyzedAt: new Date().toISOString(),
  };
}

export async function analyzeKitDocumentWithGemini(
  input: KitDocumentAnalyzeInput
): Promise<KitDocumentAnalysisResult> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new KitDocumentValidationError(
      'AI_NOT_CONFIGURED',
      'El servicio de análisis documental con IA no tiene configurada la clave GEMINI_API_KEY en el servidor.',
      503
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const hintLabel = input.documentTypeHint
    ? DOC_TYPE_LABELS[input.documentTypeHint]
    : 'No especificado (identifícalo por el contenido)';

  const promptText = [
    `Tipo indicado por el usuario: ${hintLabel}.`,
    input.fileName ? `Nombre de archivo: ${input.fileName}.` : '',
    'Analiza el documento inmobiliario adjunto o pegado y devuelve exclusivamente el JSON estructurado.',
    input.pastedText
      ? `\n--- TEXTO DEL DOCUMENTO ---\n${input.pastedText}\n--- FIN DEL DOCUMENTO ---`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const inputBlocks: Array<Record<string, unknown>> = [];
  if (input.fileBase64 && input.mimeType) {
    if (input.mimeType === 'application/pdf') {
      inputBlocks.push({
        type: 'document',
        mime_type: 'application/pdf',
        data: input.fileBase64,
      });
    } else if (input.mimeType.startsWith('image/')) {
      inputBlocks.push({
        type: 'image',
        mime_type: input.mimeType,
        data: input.fileBase64,
      });
    }
  }
  inputBlocks.push({
    type: 'text',
    text: promptText,
  });

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      input: inputBlocks as any,
      system_instruction: SYSTEM_INSTRUCTION,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: RESPONSE_SCHEMA,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new KitDocumentValidationError(
        'AI_EMPTY_RESPONSE',
        'El motor de análisis no devolvió contenido interpretable. Prueba con un archivo más nítido o pega el texto directamente.',
        502
      );
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      throw new KitDocumentValidationError(
        'AI_INVALID_JSON',
        'No se pudo estructurar la respuesta del análisis documental. Inténtalo de nuevo.',
        502
      );
    }

    return sanitizeAnalysisResult(parsed, input.documentTypeHint);
  } catch (error) {
    if (error instanceof KitDocumentValidationError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
      throw new KitDocumentValidationError(
        'AI_UPSTREAM_RATE_LIMITED',
        'El servicio de análisis documental está temporalmente saturado. Inténtalo de nuevo en unos minutos.',
        429
      );
    }
    throw new KitDocumentValidationError(
      'AI_UPSTREAM_ERROR',
      'No se pudo completar el análisis documental en este momento.',
      502
    );
  }
}

export class KitDocumentQuotaTracker {
  private readonly dailyCounts = new Map<string, number>();
  private readonly minuteWindow = new Map<string, number[]>();

  checkAndConsume(
    uid: string,
    dailyLimit: number,
    nowMs = Date.now()
  ): { allowed: boolean; code?: string; message?: string; used: number; limit: number } {
    const dayKey = `${uid}:${new Date(nowMs).toISOString().slice(0, 10)}`;
    const usedToday = this.dailyCounts.get(dayKey) ?? 0;

    if (usedToday >= dailyLimit) {
      return {
        allowed: false,
        code: 'KIT_DOCUMENT_QUOTA_EXCEEDED',
        message: `Has alcanzado el límite diario de ${dailyLimit} análisis documentales incluidos hoy. Podrás analizar más documentos mañana.`,
        used: usedToday,
        limit: dailyLimit,
      };
    }

    const recent = (this.minuteWindow.get(uid) ?? []).filter(
      (ts) => nowMs - ts < 60_000
    );
    if (recent.length >= KIT_DOCUMENT_RATE_LIMIT_PER_MINUTE) {
      return {
        allowed: false,
        code: 'KIT_DOCUMENT_RATE_LIMITED',
        message:
          'Demasiadas solicitudes de análisis en menos de un minuto. Espera unos segundos antes de enviar otro documento.',
        used: usedToday,
        limit: dailyLimit,
      };
    }

    recent.push(nowMs);
    this.minuteWindow.set(uid, recent);
    const nextUsed = usedToday + 1;
    this.dailyCounts.set(dayKey, nextUsed);

    return {
      allowed: true,
      used: nextUsed,
      limit: dailyLimit,
    };
  }
}
