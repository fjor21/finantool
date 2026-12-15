import { clampNumber } from './finance';

export const MAX_COMPARED_PROPERTIES = 5;

export interface PropertyScenarioInput {
  name: string;
  propertyPrice: number;
  downPaymentAvailable: number;
  expenseRatePercent: number;
  annualInterestRate: number;
  durationYears: number;
}

export interface CalculatedPropertyScenario {
  isValid: boolean;
  validationErrors: string[];
  loanAmount: number;
  financingPercentage: number;
  estimatedExpenses: number;
  totalInitialCashNeeded: number;
  monthlyPayment: number;
  totalInterestPaid: number;
  totalLoanCost: number;
  totalEstimatedCost: number;
}

export interface SavedScenarioRecord {
  id: string;
  input: PropertyScenarioInput;
  inComparator: boolean;
  createdAt: string;
  updatedAt: string;
}

export function validatePropertyScenario(
  input: PropertyScenarioInput
): string[] {
  const errors: string[] = [];

  if (!input.name || input.name.trim().length === 0) {
    errors.push('El nombre del escenario es obligatorio.');
  }
  if (!Number.isFinite(input.propertyPrice) || input.propertyPrice <= 0) {
    errors.push('El precio de compra debe ser mayor que 0 €.');
  }
  if (
    !Number.isFinite(input.downPaymentAvailable) ||
    input.downPaymentAvailable < 0
  ) {
    errors.push('La entrada disponible no puede ser negativa.');
  } else if (
    Number.isFinite(input.propertyPrice) &&
    input.propertyPrice > 0 &&
    input.downPaymentAvailable > input.propertyPrice
  ) {
    errors.push('La entrada disponible no puede superar el precio de compra.');
  }
  if (
    !Number.isFinite(input.expenseRatePercent) ||
    input.expenseRatePercent < 0 ||
    input.expenseRatePercent > 30
  ) {
    errors.push('El porcentaje de gastos e impuestos debe situarse entre 0 % y 30 %.');
  }
  if (
    !Number.isFinite(input.annualInterestRate) ||
    input.annualInterestRate < 0 ||
    input.annualInterestRate > 25
  ) {
    errors.push('El tipo de interés anual debe situarse entre 0 % y 25 %.');
  }
  if (
    !Number.isFinite(input.durationYears) ||
    !Number.isInteger(input.durationYears) ||
    input.durationYears < 1 ||
    input.durationYears > 40
  ) {
    errors.push('El plazo debe ser un número entero entre 1 y 40 años.');
  }

  return errors;
}

export function calculatePropertyScenario(
  input: PropertyScenarioInput
): CalculatedPropertyScenario {
  const validationErrors = validatePropertyScenario(input);

  const price = Math.max(0, Number.isFinite(input.propertyPrice) ? input.propertyPrice : 0);
  const downPayment = Math.min(
    price,
    Math.max(0, Number.isFinite(input.downPaymentAvailable) ? input.downPaymentAvailable : 0)
  );
  const expensePct = clampNumber(input.expenseRatePercent || 0, 0, 30);
  const annualRate = clampNumber(input.annualInterestRate || 0, 0, 25);
  const years = clampNumber(Math.round(input.durationYears || 1), 1, 40);

  const loanAmount = Math.max(0, price - downPayment);
  const financingPercentage = price > 0 ? (loanAmount / price) * 100 : 0;
  const estimatedExpenses = (price * expensePct) / 100;
  const totalInitialCashNeeded = downPayment + estimatedExpenses;

  const n = years * 12;
  const r = annualRate / 100 / 12;

  let monthlyPayment = 0;
  if (loanAmount > 0 && n > 0) {
    if (r === 0) {
      monthlyPayment = loanAmount / n;
    } else {
      const factor = Math.pow(1 + r, n);
      monthlyPayment = (loanAmount * (r * factor)) / (factor - 1);
    }
  }

  const totalLoanCost = monthlyPayment * n;
  const totalInterestPaid = Math.max(0, totalLoanCost - loanAmount);
  const totalEstimatedCost = downPayment + estimatedExpenses + totalLoanCost;

  return {
    isValid: validationErrors.length === 0,
    validationErrors,
    loanAmount,
    financingPercentage,
    estimatedExpenses,
    totalInitialCashNeeded,
    monthlyPayment,
    totalInterestPaid,
    totalLoanCost,
    totalEstimatedCost,
  };
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  if (raw.includes(';') || raw.includes('"') || raw.includes('\n') || raw.includes('\r')) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function csvDecimal(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toFixed(decimals).replace('.', ',');
}

export function formatIsoDateES(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/**
 * Genera un CSV con BOM UTF-8 y separador ';' compatible con Excel en España.
 */
export function buildScenariosCsv(records: SavedScenarioRecord[]): string {
  const headers = [
    'Escenario',
    'En comparador',
    'Precio de compra (EUR)',
    'Entrada disponible (EUR)',
    'Gastos e impuestos (%)',
    'Gastos e impuestos (EUR)',
    'Liquidez inicial necesaria (EUR)',
    'Importe hipoteca (EUR)',
    'Financiacion (%)',
    'Tipo de interes anual (%)',
    'Plazo (anos)',
    'Cuota mensual (EUR)',
    'Intereses totales (EUR)',
    'Coste total estimado (EUR)',
    'Fecha de creacion',
    'Ultima modificacion',
  ];

  const rows = records.map((rec) => {
    const calc = calculatePropertyScenario(rec.input);
    return [
      rec.input.name,
      rec.inComparator ? 'Si' : 'No',
      csvDecimal(rec.input.propertyPrice, 2),
      csvDecimal(rec.input.downPaymentAvailable, 2),
      csvDecimal(rec.input.expenseRatePercent, 2),
      csvDecimal(calc.estimatedExpenses, 2),
      csvDecimal(calc.totalInitialCashNeeded, 2),
      csvDecimal(calc.loanAmount, 2),
      csvDecimal(calc.financingPercentage, 2),
      csvDecimal(rec.input.annualInterestRate, 2),
      String(Math.round(rec.input.durationYears)),
      csvDecimal(calc.monthlyPayment, 2),
      csvDecimal(calc.totalInterestPaid, 2),
      csvDecimal(calc.totalEstimatedCost, 2),
      formatIsoDateES(rec.createdAt),
      formatIsoDateES(rec.updatedAt),
    ]
      .map(escapeCsvCell)
      .join(';');
  });

  const csvBody = [headers.map(escapeCsvCell).join(';'), ...rows].join('\r\n');
  return `\uFEFF${csvBody}`;
}

export function downloadScenariosCsv(
  records: SavedScenarioRecord[],
  filenamePrefix = 'FinanTool-Escenarios'
): void {
  const csv = buildScenariosCsv(records);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const datePart = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${filenamePrefix}-${datePart}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
