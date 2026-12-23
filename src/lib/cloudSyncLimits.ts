import { formatEUR, formatNumberES, formatPercentES, NUMERIC_LIMITS } from '../utils/finance';
import type { SavedScenarioRecord } from '../utils/scenarios';
import type {
  PurchasePlanInputs,
  PurchasePlanSavingsSnapshot,
} from '../utils/purchasePlanEngine';
import type { HomebuyerWorkspaceState } from '../utils/homebuyerKitEngine';

export interface CloudSyncLimitSet {
  label: string;
  scenarioPropertyPriceMin: number;
  scenarioPropertyPriceMax: number;
  expenseRateMax: number;
  annualInterestRateMax: number;
  durationYearsMin: number;
  durationYearsMax: number;
  planPropertyPriceMin: number;
  planPropertyPriceMax: number;
  planMonthlyIncomeMin: number;
  planMonthlyIncomeMax: number;
  planSavingsMax: number;
  planMonthlyExpensesMax: number;
  planMonthlySavingsMax: number;
  planFeeMax: number;
  planSavingsYieldMax: number;
  itpRateMax: number;
  ivaRateMax: number;
  ajdRateMax: number;
  savingsEntryMax: number;
  earlyRepaymentMax: number;
  earlyRepaymentYearMin: number;
  earlyRepaymentYearMax: number;
}

/**
 * Límites de las reglas de Firestore actualmente desplegadas en producción.
 * Se validan de forma explícita SIN recortar ni modificar jamás el valor local del usuario.
 */
export const ACTIVE_CLOUD_SYNC_LIMITS: CloudSyncLimitSet = {
  label: 'reglas desplegadas actualmente',
  scenarioPropertyPriceMin: 1,
  scenarioPropertyPriceMax: 10_000_000,
  expenseRateMax: 30,
  annualInterestRateMax: 25,
  durationYearsMin: 1,
  durationYearsMax: 40,
  planPropertyPriceMin: 10_000,
  planPropertyPriceMax: 10_000_000,
  planMonthlyIncomeMin: 1,
  planMonthlyIncomeMax: 1_000_000,
  planSavingsMax: 50_000_000,
  planMonthlyExpensesMax: 1_000_000,
  planMonthlySavingsMax: 1_000_000,
  planFeeMax: 200_000,
  planSavingsYieldMax: 25,
  itpRateMax: 25,
  ivaRateMax: 25,
  ajdRateMax: 10,
  savingsEntryMax: 50_000_000,
  earlyRepaymentMax: 10_000_000,
  earlyRepaymentYearMin: 1,
  earlyRepaymentYearMax: 40,
};

/**
 * Límites ampliados preparados en firestore.rules local (pendientes de revisión y despliegue).
 */
export const EXPANDED_CLOUD_SYNC_LIMITS: CloudSyncLimitSet = {
  label: 'reglas ampliadas preparadas en local',
  scenarioPropertyPriceMin: 1,
  scenarioPropertyPriceMax: NUMERIC_LIMITS.propertyPriceMax, // 100 M€
  expenseRateMax: 30,
  annualInterestRateMax: 25,
  durationYearsMin: 1,
  durationYearsMax: 40,
  planPropertyPriceMin: 10_000,
  planPropertyPriceMax: NUMERIC_LIMITS.propertyPriceMax, // 100 M€
  planMonthlyIncomeMin: 1,
  planMonthlyIncomeMax: NUMERIC_LIMITS.incomeMax, // 5 M€/mes
  planSavingsMax: NUMERIC_LIMITS.savingsMax, // 250 M€
  planMonthlyExpensesMax: NUMERIC_LIMITS.incomeMax, // 5 M€/mes
  planMonthlySavingsMax: NUMERIC_LIMITS.incomeMax, // 5 M€/mes
  planFeeMax: NUMERIC_LIMITS.feeMax, // 1 M€
  planSavingsYieldMax: 25,
  itpRateMax: 25,
  ivaRateMax: 25,
  ajdRateMax: 10,
  savingsEntryMax: NUMERIC_LIMITS.savingsMax, // 250 M€
  earlyRepaymentMax: NUMERIC_LIMITS.propertyPriceMax, // 100 M€
  earlyRepaymentYearMin: 1,
  earlyRepaymentYearMax: 40,
};

export interface CloudSyncBlockedField {
  field: string;
  label: string;
  value: number;
  limit: number;
  bound: 'min' | 'max' | 'invalid';
  reason: string;
}

export interface CloudSyncValidationResult {
  ok: boolean;
  blockedFields: CloudSyncBlockedField[];
}

export type CloudSyncBlockedEntity =
  | 'scenario'
  | 'purchasePlan'
  | 'savingsSnapshot'
  | 'homebuyerWorkspace';

export function formatBlockedFieldsSummary(
  blockedFields: CloudSyncBlockedField[]
): string {
  if (blockedFields.length === 0) return '';
  if (blockedFields.length === 1) {
    const f = blockedFields[0];
    return `Sincronización bloqueada para proteger tus datos: ${f.reason} Tu valor original se conserva íntegro en este navegador.`;
  }
  const names = blockedFields.map((f) => f.label).join(', ');
  return `Sincronización bloqueada en ${blockedFields.length} campos (${names}) para evitar recortes. Tus valores originales se conservan íntegros en este navegador.`;
}

export class CloudSyncBlockedError extends Error {
  readonly code = 'cloud_sync_blocked';
  readonly entityType: CloudSyncBlockedEntity;
  readonly entityId: string;
  readonly blockedFields: CloudSyncBlockedField[];

  constructor(
    entityType: CloudSyncBlockedEntity,
    entityId: string,
    blockedFields: CloudSyncBlockedField[],
    message?: string
  ) {
    super(message || formatBlockedFieldsSummary(blockedFields));
    this.name = 'CloudSyncBlockedError';
    this.entityType = entityType;
    this.entityId = entityId;
    this.blockedFields = blockedFields;
  }
}

export function isCloudSyncBlockedError(
  error: unknown
): error is CloudSyncBlockedError {
  if (error instanceof CloudSyncBlockedError) return true;
  return (
    Boolean(error) &&
    typeof error === 'object' &&
    (error as { code?: string }).code === 'cloud_sync_blocked' &&
    Array.isArray((error as { blockedFields?: unknown }).blockedFields)
  );
}

function checkCurrencyRange(
  blockedFields: CloudSyncBlockedField[],
  field: string,
  label: string,
  value: number,
  min: number,
  max: number,
  unitSuffix = ''
): void {
  if (!Number.isFinite(value)) {
    blockedFields.push({
      field,
      label,
      value,
      limit: max,
      bound: 'invalid',
      reason: `«${label}» no contiene un importe numérico válido.`,
    });
    return;
  }
  if (value < min) {
    blockedFields.push({
      field,
      label,
      value,
      limit: min,
      bound: 'min',
      reason: `«${label}» (${formatEUR(value)}${unitSuffix}) está por debajo del mínimo admitido en la nube (${formatEUR(min)}${unitSuffix}).`,
    });
    return;
  }
  if (value > max) {
    blockedFields.push({
      field,
      label,
      value,
      limit: max,
      bound: 'max',
      reason: `«${label}» (${formatEUR(value)}${unitSuffix}) supera el límite actual de la nube (${formatEUR(max)}${unitSuffix}).`,
    });
  }
}

function checkPercentRange(
  blockedFields: CloudSyncBlockedField[],
  field: string,
  label: string,
  value: number,
  min: number,
  max: number
): void {
  if (!Number.isFinite(value)) {
    blockedFields.push({
      field,
      label,
      value,
      limit: max,
      bound: 'invalid',
      reason: `«${label}» no contiene un porcentaje válido.`,
    });
    return;
  }
  if (value < min || value > max) {
    blockedFields.push({
      field,
      label,
      value,
      limit: value < min ? min : max,
      bound: value < min ? 'min' : 'max',
      reason: `«${label}» (${formatPercentES(value, 2)}) queda fuera del rango admitido en la nube (${formatPercentES(min, 0)} – ${formatPercentES(max, 0)}).`,
    });
  }
}

function checkIntegerRange(
  blockedFields: CloudSyncBlockedField[],
  field: string,
  label: string,
  value: number,
  min: number,
  max: number,
  unit: string
): void {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    blockedFields.push({
      field,
      label,
      value,
      limit: max,
      bound: 'invalid',
      reason: `«${label}» (${formatNumberES(value)}) debe ser un número entero de ${unit} para sincronizarse.`,
    });
    return;
  }
  if (value < min || value > max) {
    blockedFields.push({
      field,
      label,
      value,
      limit: value < min ? min : max,
      bound: value < min ? 'min' : 'max',
      reason: `«${label}» (${formatNumberES(value)} ${unit}) queda fuera del rango admitido en la nube (${formatNumberES(min)} – ${formatNumberES(max)} ${unit}).`,
    });
  }
}

export function validateScenarioForCloudSync(
  record: SavedScenarioRecord,
  limits: CloudSyncLimitSet = ACTIVE_CLOUD_SYNC_LIMITS
): CloudSyncValidationResult {
  const blockedFields: CloudSyncBlockedField[] = [];
  const { input } = record;

  checkCurrencyRange(
    blockedFields,
    'propertyPrice',
    'Precio de la vivienda',
    input.propertyPrice,
    limits.scenarioPropertyPriceMin,
    limits.scenarioPropertyPriceMax
  );

  if (!Number.isFinite(input.downPaymentAvailable)) {
    blockedFields.push({
      field: 'downPaymentAvailable',
      label: 'Entrada disponible',
      value: input.downPaymentAvailable,
      limit: input.propertyPrice,
      bound: 'invalid',
      reason: '«Entrada disponible» no contiene un importe válido.',
    });
  } else if (input.downPaymentAvailable < 0) {
    blockedFields.push({
      field: 'downPaymentAvailable',
      label: 'Entrada disponible',
      value: input.downPaymentAvailable,
      limit: 0,
      bound: 'min',
      reason: `«Entrada disponible» (${formatEUR(input.downPaymentAvailable)}) no puede ser negativa en la nube.`,
    });
  } else if (
    Number.isFinite(input.propertyPrice) &&
    input.downPaymentAvailable > input.propertyPrice
  ) {
    blockedFields.push({
      field: 'downPaymentAvailable',
      label: 'Entrada disponible',
      value: input.downPaymentAvailable,
      limit: input.propertyPrice,
      bound: 'max',
      reason: `«Entrada disponible» (${formatEUR(input.downPaymentAvailable)}) supera el precio de la vivienda (${formatEUR(input.propertyPrice)}).`,
    });
  }

  checkPercentRange(
    blockedFields,
    'expenseRatePercent',
    'Gastos estimados',
    input.expenseRatePercent,
    0,
    limits.expenseRateMax
  );
  checkPercentRange(
    blockedFields,
    'annualInterestRate',
    'Tipo de interés anual',
    input.annualInterestRate,
    0,
    limits.annualInterestRateMax
  );
  checkIntegerRange(
    blockedFields,
    'durationYears',
    'Plazo hipotecario',
    input.durationYears,
    limits.durationYearsMin,
    limits.durationYearsMax,
    'años'
  );

  return { ok: blockedFields.length === 0, blockedFields };
}

export function validatePurchasePlanForCloudSync(
  plan: PurchasePlanInputs,
  limits: CloudSyncLimitSet = ACTIVE_CLOUD_SYNC_LIMITS
): CloudSyncValidationResult {
  const blockedFields: CloudSyncBlockedField[] = [];

  checkCurrencyRange(
    blockedFields,
    'monthlyNetHouseholdIncome',
    'Ingresos netos mensuales',
    plan.monthlyNetHouseholdIncome,
    limits.planMonthlyIncomeMin,
    limits.planMonthlyIncomeMax,
    '/mes'
  );
  checkCurrencyRange(
    blockedFields,
    'currentSavings',
    'Ahorro actual disponible',
    plan.currentSavings,
    0,
    limits.planSavingsMax
  );
  checkCurrencyRange(
    blockedFields,
    'monthlyHabitualExpenses',
    'Gastos mensuales habituales',
    plan.monthlyHabitualExpenses,
    0,
    limits.planMonthlyExpensesMax,
    '/mes'
  );
  checkCurrencyRange(
    blockedFields,
    'plannedMonthlySavings',
    'Ahorro mensual previsto',
    plan.plannedMonthlySavings,
    0,
    limits.planMonthlySavingsMax,
    '/mes'
  );
  checkCurrencyRange(
    blockedFields,
    'targetPropertyPrice',
    'Precio objetivo de la vivienda',
    plan.targetPropertyPrice,
    limits.planPropertyPriceMin,
    limits.planPropertyPriceMax
  );

  if (
    plan.desiredFinancingPercent !== null &&
    plan.desiredFinancingPercent !== undefined
  ) {
    checkPercentRange(
      blockedFields,
      'desiredFinancingPercent',
      'Porcentaje de financiación',
      plan.desiredFinancingPercent,
      1,
      100
    );
  }

  checkPercentRange(
    blockedFields,
    'annualInterestRate',
    'Tipo de interés anual',
    plan.annualInterestRate,
    0,
    limits.annualInterestRateMax
  );
  checkIntegerRange(
    blockedFields,
    'durationYears',
    'Plazo hipotecario',
    plan.durationYears,
    limits.durationYearsMin,
    limits.durationYearsMax,
    'años'
  );
  checkPercentRange(
    blockedFields,
    'annualSavingsYieldPercent',
    'Rentabilidad anual del ahorro',
    plan.annualSavingsYieldPercent,
    0,
    limits.planSavingsYieldMax
  );
  checkPercentRange(
    blockedFields,
    'itpRatePercent',
    'Tipo de ITP',
    plan.itpRatePercent,
    0,
    limits.itpRateMax
  );
  checkPercentRange(
    blockedFields,
    'ivaRatePercent',
    'Tipo de IVA/IGIC',
    plan.ivaRatePercent,
    0,
    limits.ivaRateMax
  );
  checkPercentRange(
    blockedFields,
    'ajdRatePercent',
    'Tipo de AJD',
    plan.ajdRatePercent,
    0,
    limits.ajdRateMax
  );

  checkCurrencyRange(blockedFields, 'notaryFee', 'Notaría', plan.notaryFee, 0, limits.planFeeMax);
  checkCurrencyRange(blockedFields, 'registryFee', 'Registro', plan.registryFee, 0, limits.planFeeMax);
  checkCurrencyRange(blockedFields, 'agencyFee', 'Gestoría', plan.agencyFee, 0, limits.planFeeMax);
  checkCurrencyRange(blockedFields, 'appraisalFee', 'Tasación', plan.appraisalFee, 0, limits.planFeeMax);
  checkCurrencyRange(blockedFields, 'otherFees', 'Otros gastos', plan.otherFees, 0, limits.planFeeMax);

  return { ok: blockedFields.length === 0, blockedFields };
}

export function validateSavingsEntryForCloudSync(
  entry: PurchasePlanSavingsSnapshot,
  limits: CloudSyncLimitSet = ACTIVE_CLOUD_SYNC_LIMITS
): CloudSyncValidationResult {
  const blockedFields: CloudSyncBlockedField[] = [];
  checkCurrencyRange(
    blockedFields,
    'amountEur',
    'Ahorro acumulado del mes',
    entry.amountEur,
    0,
    limits.savingsEntryMax
  );
  return { ok: blockedFields.length === 0, blockedFields };
}

export function validateHomebuyerWorkspaceForCloudSync(
  workspace: HomebuyerWorkspaceState,
  limits: CloudSyncLimitSet = ACTIVE_CLOUD_SYNC_LIMITS
): CloudSyncValidationResult {
  const blockedFields: CloudSyncBlockedField[] = [];
  checkCurrencyRange(
    blockedFields,
    'earlyRepaymentAmount',
    'Amortización anticipada',
    workspace.earlyRepaymentAmount,
    0,
    limits.earlyRepaymentMax
  );
  if (
    !Number.isFinite(workspace.earlyRepaymentAtYear) ||
    workspace.earlyRepaymentAtYear < limits.earlyRepaymentYearMin ||
    workspace.earlyRepaymentAtYear > limits.earlyRepaymentYearMax
  ) {
    blockedFields.push({
      field: 'earlyRepaymentAtYear',
      label: 'Año de amortización anticipada',
      value: workspace.earlyRepaymentAtYear,
      limit:
        workspace.earlyRepaymentAtYear < limits.earlyRepaymentYearMin
          ? limits.earlyRepaymentYearMin
          : limits.earlyRepaymentYearMax,
      bound:
        !Number.isFinite(workspace.earlyRepaymentAtYear)
          ? 'invalid'
          : workspace.earlyRepaymentAtYear < limits.earlyRepaymentYearMin
            ? 'min'
            : 'max',
      reason: `«Año de amortización anticipada» (${formatNumberES(workspace.earlyRepaymentAtYear)}) queda fuera del rango admitido (${limits.earlyRepaymentYearMin} – ${limits.earlyRepaymentYearMax} años).`,
    });
  }
  return { ok: blockedFields.length === 0, blockedFields };
}
