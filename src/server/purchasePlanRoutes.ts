import express, { type Response, type Router } from 'express';
import { jsPDF } from 'jspdf';
import {
  createFirebaseAuthMiddleware,
  requireEmailVerified,
  type AuthenticatedRequest,
  type VerifyIdTokenFn,
} from './authMiddleware.ts';
import {
  classifyFirestoreServerError,
  readUserEntitlementsFromFirestore,
  type ServerAccountEntitlements,
} from './firebaseAdmin.ts';

export interface PurchasePlanRouterDeps {
  verifyToken?: VerifyIdTokenFn;
  readEntitlements?: (uid: string) => Promise<ServerAccountEntitlements>;
}

interface SanitizedPlanSnapshot {
  monthLabel: string;
  amountEur: number;
  note: string;
}

interface SanitizedPurchasePlanPayload {
  name: string;
  buyersCount: 1 | 2;
  monthlyNetHouseholdIncome: number;
  currentSavings: number;
  monthlyHabitualExpenses: number;
  plannedMonthlySavings: number;
  community: string;
  targetPropertyPrice: number;
  propertyType: 'second-hand' | 'new';
  targetPurchaseDate: string;
  desiredFinancingPercent: number | null;
  annualInterestRate: number;
  durationYears: number;
  annualSavingsYieldPercent: number;
  itpRatePercent: number;
  ivaRatePercent: number;
  ajdRatePercent: number;
  notaryFee: number;
  registryFee: number;
  agencyFee: number;
  appraisalFee: number;
  otherFees: number;
  completedTaskIds: string[];
  snapshots: SanitizedPlanSnapshot[];
}

function clampNum(
  raw: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function formatNumberES(value: number, decimals = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

function pdfEUR(value: number, decimals = 0): string {
  return `${formatNumberES(value, decimals)} EUR`;
}

function formatPercentES(value: number, decimals = 2): string {
  return `${formatNumberES(value, decimals)} %`;
}

function formatMonthsDuration(totalMonths: number): string {
  if (!Number.isFinite(totalMonths) || totalMonths <= 0) return '0 meses';
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years === 0) return `${months} ${months === 1 ? 'mes' : 'meses'}`;
  if (months === 0) return `${years} ${years === 1 ? 'año' : 'años'}`;
  return `${years} ${years === 1 ? 'año' : 'años'} y ${months} ${months === 1 ? 'mes' : 'meses'}`;
}

function computeFrenchMonthlyPaymentServer(
  principal: number,
  annualRatePercent: number,
  durationYears: number
): number {
  if (principal <= 0 || durationYears <= 0) return 0;
  const n = durationYears * 12;
  const r = annualRatePercent / 100 / 12;
  if (r === 0) return principal / n;
  const factor = Math.pow(1 + r, n);
  return (principal * (r * factor)) / (factor - 1);
}

function projectSavingsServer(
  initial: number,
  monthly: number,
  annualYieldPercent: number,
  months: number
): number {
  const rMonth = annualYieldPercent / 100 / 12;
  if (months <= 0) return initial;
  if (rMonth === 0) return initial + monthly * months;
  const factor = Math.pow(1 + rMonth, months);
  return initial * factor + monthly * ((factor - 1) / rMonth);
}

function sanitizePurchasePlanPayload(
  rawPlan: unknown,
  rawSnapshots: unknown
): SanitizedPurchasePlanPayload {
  const obj =
    rawPlan && typeof rawPlan === 'object'
      ? (rawPlan as Record<string, unknown>)
      : {};

  const rawDate =
    typeof obj.targetPurchaseDate === 'string'
      ? obj.targetPurchaseDate.trim()
      : '';
  const defaultDate = (() => {
    const dt = new Date();
    dt.setMonth(dt.getMonth() + 30);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  })();

  const desiredFinancing =
    obj.desiredFinancingPercent === null ||
    obj.desiredFinancingPercent === undefined ||
    obj.desiredFinancingPercent === ''
      ? null
      : clampNum(obj.desiredFinancingPercent, 1, 100, 80);

  const completedTaskIds = Array.isArray(obj.completedTaskIds)
    ? obj.completedTaskIds
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 64))
        .slice(0, 25)
    : [];

  const snapshots: SanitizedPlanSnapshot[] = Array.isArray(rawSnapshots)
    ? rawSnapshots
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .slice(0, 24)
        .map((s) => ({
          monthLabel:
            typeof s.monthLabel === 'string' &&
            /^\d{4}-(0[1-9]|1[0-2])$/.test(s.monthLabel)
              ? s.monthLabel
              : new Date().toISOString().slice(0, 7),
          amountEur: clampNum(s.amountEur, 0, 250_000_000, 0),
          note:
            typeof s.note === 'string'
              ? s.note.trim().slice(0, 120)
              : '',
        }))
    : [];

  return {
    name:
      typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim().slice(0, 100)
        : 'Mi plan de compra',
    buyersCount: Number(obj.buyersCount) === 2 ? 2 : 1,
    monthlyNetHouseholdIncome: clampNum(
      obj.monthlyNetHouseholdIncome,
      1,
      5_000_000,
      3000
    ),
    currentSavings: clampNum(obj.currentSavings, 0, 250_000_000, 28000),
    monthlyHabitualExpenses: clampNum(
      obj.monthlyHabitualExpenses,
      0,
      5_000_000,
      1850
    ),
    plannedMonthlySavings: clampNum(
      obj.plannedMonthlySavings,
      0,
      5_000_000,
      950
    ),
    community:
      typeof obj.community === 'string' && obj.community.trim()
        ? obj.community.trim().slice(0, 60)
        : 'Madrid (Comunidad de)',
    targetPropertyPrice: clampNum(
      obj.targetPropertyPrice,
      10000,
      100_000_000,
      230000
    ),
    propertyType: obj.propertyType === 'new' ? 'new' : 'second-hand',
    targetPurchaseDate: /^\d{4}-(0[1-9]|1[0-2])$/.test(rawDate)
      ? rawDate
      : defaultDate,
    desiredFinancingPercent: desiredFinancing,
    annualInterestRate: clampNum(obj.annualInterestRate, 0, 25, 3.1),
    durationYears: Math.round(clampNum(obj.durationYears, 1, 40, 30)),
    annualSavingsYieldPercent: clampNum(
      obj.annualSavingsYieldPercent,
      0,
      25,
      0
    ),
    itpRatePercent: clampNum(obj.itpRatePercent, 0, 25, 8),
    ivaRatePercent: clampNum(obj.ivaRatePercent, 0, 25, 10),
    ajdRatePercent: clampNum(obj.ajdRatePercent, 0, 10, 1),
    notaryFee: clampNum(obj.notaryFee, 0, 1_000_000, 950),
    registryFee: clampNum(obj.registryFee, 0, 1_000_000, 600),
    agencyFee: clampNum(obj.agencyFee, 0, 1_000_000, 450),
    appraisalFee: clampNum(obj.appraisalFee, 0, 1_000_000, 400),
    otherFees: clampNum(obj.otherFees, 0, 1_000_000, 150),
    completedTaskIds,
    snapshots,
  };
}

function buildPurchasePlanPdfBuffer(
  plan: SanitizedPurchasePlanPayload
): Buffer {
  const effectiveFinancing = plan.desiredFinancingPercent ?? 80;
  const loanAmount = (plan.targetPropertyPrice * effectiveFinancing) / 100;
  const downPayment = Math.max(0, plan.targetPropertyPrice - loanAmount);

  const taxAmount =
    plan.propertyType === 'second-hand'
      ? (plan.targetPropertyPrice * plan.itpRatePercent) / 100
      : (plan.targetPropertyPrice * (plan.ivaRatePercent + plan.ajdRatePercent)) /
        100;
  const adminFees =
    plan.notaryFee +
    plan.registryFee +
    plan.agencyFee +
    plan.appraisalFee +
    plan.otherFees;
  const totalClosingCosts = taxAmount + adminFees;
  const totalCashNeeded = downPayment + totalClosingCosts;
  const capitalShortfall = Math.max(0, totalCashNeeded - plan.currentSavings);
  const progressPct =
    totalCashNeeded > 0
      ? Math.min(100, (plan.currentSavings / totalCashNeeded) * 100)
      : 100;

  const rMonth = plan.annualSavingsYieldPercent / 100 / 12;
  let monthsToGoal: number | null =
    plan.currentSavings >= totalCashNeeded ? 0 : null;
  let balance = plan.currentSavings;
  let m = 0;
  while (m < 600 && monthsToGoal === null) {
    m += 1;
    balance = balance + balance * rMonth + plan.plannedMonthlySavings;
    if (balance >= totalCashNeeded) {
      monthsToGoal = m;
    }
    if (plan.plannedMonthlySavings === 0 && rMonth === 0 && m >= 36) break;
  }

  const monthlyMortgage = computeFrenchMonthlyPaymentServer(
    loanAmount,
    plan.annualInterestRate,
    plan.durationYears
  );
  const stressMortgage = computeFrenchMonthlyPaymentServer(
    loanAmount,
    Math.min(25, plan.annualInterestRate + 1.5),
    plan.durationYears
  );
  const effortPct =
    plan.monthlyNetHouseholdIncome > 0
      ? (monthlyMortgage / plan.monthlyNetHouseholdIncome) * 100
      : 0;

  const s12 = projectSavingsServer(
    plan.currentSavings,
    plan.plannedMonthlySavings,
    plan.annualSavingsYieldPercent,
    12
  );
  const s24 = projectSavingsServer(
    plan.currentSavings,
    plan.plannedMonthlySavings,
    plan.annualSavingsYieldPercent,
    24
  );
  const s36 = projectSavingsServer(
    plan.currentSavings,
    plan.plannedMonthlySavings,
    plan.annualSavingsYieldPercent,
    36
  );

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 18;
    }
  };

  const drawSection = (title: string, subtitle?: string) => {
    ensureSpace(16);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageWidth - margin, y);
    y += 5.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(11, 27, 50);
    doc.text(title, margin, y);
    y += 4.5;
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(100, 116, 139);
      doc.text(subtitle, margin, y);
      y += 4.8;
    }
  };

  const drawRow = (label: string, value: string, bold = false) => {
    ensureSpace(6.5);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(51, 65, 85);
    doc.text(label, margin, y);
    doc.setTextColor(bold ? 14 : 11, bold ? 124 : 27, bold ? 91 : 50);
    doc.text(value, pageWidth - margin, y, { align: 'right' });
    y += 5.5;
  };

  doc.setFillColor(11, 27, 50);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(`FinanTool · Mi plan de compra: ${plan.name}`, margin, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${plan.community} · ${plan.propertyType === 'second-hand' ? 'Segunda mano' : 'Obra nueva'} · ${plan.buyersCount} ${plan.buyersCount === 1 ? 'comprador' : 'compradores'}`,
    margin,
    21
  );

  y = 38;
  drawSection(
    '1. Resumen de objetivo y liquidez necesaria',
    `Fecha objetivo indicada: ${plan.targetPurchaseDate} · Progreso actual: ${formatPercentES(progressPct, 1)}`
  );
  drawRow('Precio aproximado de vivienda', pdfEUR(plan.targetPropertyPrice));
  drawRow(
    `Entrada estimada (${formatPercentES(100 - effectiveFinancing, 0)})`,
    pdfEUR(downPayment)
  );
  drawRow('Impuestos y gastos estimados de compraventa', pdfEUR(totalClosingCosts));
  drawRow('Dinero total necesario para comprar', pdfEUR(totalCashNeeded), true);
  drawRow('Ahorros disponibles actuales', pdfEUR(plan.currentSavings));
  drawRow(
    capitalShortfall > 0 ? 'Capital pendiente por reunir' : 'Liquidez sobrante tras compra',
    pdfEUR(
      capitalShortfall > 0
        ? capitalShortfall
        : Math.max(0, plan.currentSavings - totalCashNeeded)
    ),
    true
  );
  drawRow(
    'Tiempo estimado para alcanzar el objetivo',
    monthsToGoal !== null
      ? monthsToGoal === 0
        ? 'Objetivo ya cubierto'
        : formatMonthsDuration(monthsToGoal)
      : plan.plannedMonthlySavings === 0 && rMonth === 0
        ? 'No alcanzable con ahorro mensual 0 EUR'
        : 'Mas de 50 anos con el ahorro actual'
  );

  y += 2;
  drawSection(
    '2. Desglose editable de impuestos y gastos',
    'Valores orientativos editables sujetos a confirmación en la comunidad autónoma y notaría'
  );
  drawRow(
    plan.propertyType === 'second-hand'
      ? `ITP estimado (${formatPercentES(plan.itpRatePercent, 2)})`
      : `IVA (${formatPercentES(plan.ivaRatePercent, 2)}) + AJD (${formatPercentES(plan.ajdRatePercent, 2)}) estimados`,
    pdfEUR(taxAmount)
  );
  drawRow('Notaría estimada', pdfEUR(plan.notaryFee));
  drawRow('Registro de la Propiedad estimado', pdfEUR(plan.registryFee));
  drawRow('Gestoría estimada', pdfEUR(plan.agencyFee));
  drawRow('Tasación homologada estimada', pdfEUR(plan.appraisalFee));
  drawRow('Otros costes previstos', pdfEUR(plan.otherFees));

  y += 2;
  drawSection(
    '3. Capacidad hipotecaria (Sistema de amortización francés)',
    `Financiación ${formatPercentES(effectiveFinancing, 0)} (${pdfEUR(loanAmount)}) a ${plan.durationYears} años al ${formatPercentES(plan.annualInterestRate, 2)}`
  );
  drawRow('Ingresos netos mensuales del hogar', pdfEUR(plan.monthlyNetHouseholdIncome));
  drawRow('Gastos mensuales habituales', pdfEUR(plan.monthlyHabitualExpenses));
  drawRow('Ahorro mensual previsto', pdfEUR(plan.plannedMonthlySavings));
  drawRow('Cuota hipotecaria orientativa', `${pdfEUR(monthlyMortgage, 2)} / mes`, true);
  drawRow('Porcentaje de ingresos destinado a cuota', formatPercentES(effortPct, 1));
  drawRow(
    `Escenario estrés (+1,50 % interés: ${formatPercentES(Math.min(25, plan.annualInterestRate + 1.5), 2)})`,
    `${pdfEUR(stressMortgage, 2)} / mes`
  );

  y += 2;
  drawSection(
    '4. Proyección de ahorro a 12, 24 y 36 meses',
    `Rentabilidad anual considerada: ${formatPercentES(plan.annualSavingsYieldPercent, 2)}`
  );
  drawRow('Ahorro proyectado a 12 meses', pdfEUR(s12));
  drawRow('Ahorro proyectado a 24 meses', pdfEUR(s24));
  drawRow('Ahorro proyectado a 36 meses', pdfEUR(s36), true);

  if (plan.snapshots.length > 0) {
    y += 2;
    drawSection(
      '5. Historial real de evolución del ahorro',
      'Registros guardados en tu cuenta FinanTool Premium'
    );
    for (const snap of plan.snapshots.slice(0, 12)) {
      drawRow(
        `${snap.monthLabel}${snap.note ? ` · ${snap.note}` : ''}`,
        pdfEUR(snap.amountEur)
      );
    }
  }

  y += 3;
  ensureSpace(16);
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  const disclaimer = doc.splitTextToSize(
    'Aviso informativo: este informe personalizado refleja cálculos matemáticos orientativos sobre los datos y supuestos editables introducidos por el usuario. Los tipos fiscales autonómicos, aranceles y cuotas bancarias no tienen carácter definitivo ni constituyen oferta vinculante.',
    contentWidth
  ) as string[];
  doc.text(disclaimer, margin, y);

  return Buffer.from(doc.output('arraybuffer'));
}

export function createPurchasePlanRouter(
  deps: PurchasePlanRouterDeps = {}
): Router {
  const router = express.Router();
  const authMiddleware = createFirebaseAuthMiddleware(deps.verifyToken);
  const readEntitlements =
    deps.readEntitlements ?? readUserEntitlementsFromFirestore;

  router.post(
    '/report-pdf',
    express.json({ limit: '64kb' }),
    authMiddleware,
    requireEmailVerified,
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const uid = req.auth?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Autenticación requerida.', code: 'AUTH_REQUIRED' });
        return;
      }

      try {
        const account = await readEntitlements(uid);
        if (account.plan !== 'premium') {
          res.status(403).json({
            error:
              'La descarga del informe PDF personalizado de «Mi plan de compra» requiere FinanTool Premium activo (7,99 €/mes).',
            code: 'PREMIUM_REQUIRED',
          });
          return;
        }

        const body =
          req.body && typeof req.body === 'object'
            ? (req.body as Record<string, unknown>)
            : {};
        const safePlan = sanitizePurchasePlanPayload(body.plan, body.snapshots);
        const pdfBuffer = buildPurchasePlanPdfBuffer(safePlan);
        const datePart = new Date().toISOString().slice(0, 10);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="FinanTool-Mi-Plan-Compra-${datePart}.pdf"`
        );
        res.status(200).send(pdfBuffer);
      } catch (error) {
        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error: 'El backend no dispone de permisos IAM suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }
        res.status(500).json({
          error: 'No se pudo generar el informe PDF personalizado del plan de compra.',
          code: 'PURCHASE_PLAN_PDF_ERROR',
        });
      }
    }
  );

  return router;
}
