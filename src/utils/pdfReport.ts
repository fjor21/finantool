import { jsPDF } from 'jspdf';
import {
  calculateMortgageAffordability,
  calculatePurchaseCosts,
  calculateSavingsSimulation,
  formatMonthsDuration,
  formatNumberES,
  formatPercentES,
} from './finance';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';

/**
 * Formatea importes para PDF con fuentes estándar Type-1 evitando problemas de glifos con el símbolo €.
 */
function pdfEUR(value: number, decimals = 0): string {
  return `${formatNumberES(value, decimals)} EUR`;
}

export function generateFinancialReportPdf(
  state: FinanToolPersistedState
): void {
  const mortgage = calculateMortgageAffordability(state.mortgage);
  const costs = calculatePurchaseCosts(state.purchaseCosts);
  const savings = calculateSavingsSimulation(state.savings);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  const generatedAt = new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date());

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      doc.addPage();
      y = 18;
    }
  };

  const drawSectionHeader = (title: string, subtitle?: string) => {
    ensureSpace(16);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageWidth - margin, y);
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(11, 27, 50);
    doc.text(title, margin, y);
    y += 5;
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(subtitle, margin, y);
      y += 5;
    }
  };

  const drawKeyValueRow = (
    label: string,
    value: string,
    tag?: 'Dato usuario' | 'Supuesto editable' | 'Resultado',
    highlight = false
  ) => {
    ensureSpace(8);
    doc.setFont('helvetica', highlight ? 'bold' : 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);

    const leftText = tag ? `${label} (${tag})` : label;
    const valueWidth = doc.getTextWidth(value);
    const maxLeftWidth = Math.max(60, contentWidth - valueWidth - 6);
    const leftLines = doc.splitTextToSize(leftText, maxLeftWidth) as string[];
    doc.text(leftLines, margin, y);

    doc.setFont('helvetica', highlight ? 'bold' : 'normal');
    doc.setTextColor(highlight ? 14 : 11, highlight ? 124 : 27, highlight ? 91 : 50);
    doc.text(value, pageWidth - margin, y, { align: 'right' });
    y += Math.max(5.8, leftLines.length * 4.2 + 1.6);
  };

  // Encabezado del informe
  doc.setFillColor(11, 27, 50);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('FinanTool', margin, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text('Informe personalizado de planificación para compra de vivienda', margin, 18.5);
  doc.setFontSize(8.5);
  doc.text(`Fecha de cálculo: ${generatedAt}`, pageWidth - margin, 18.5, {
    align: 'right',
  });

  y = 36;

  // 1. Resumen ejecutivo
  drawSectionHeader(
    '1. Resumen ejecutivo de viabilidad',
    'Valores calculados directamente a partir de tus datos y supuestos configurados'
  );

  drawKeyValueRow(
    'Precio de vivienda analizado (Hipoteca)',
    pdfEUR(state.mortgage.propertyPrice),
    'Dato usuario'
  );
  drawKeyValueRow(
    'Cuota hipotecaria mensual estimada',
    `${pdfEUR(mortgage.monthlyPayment, 2)} / mes`,
    'Resultado',
    true
  );
  drawKeyValueRow(
    'Endeudamiento resultante (DTI)',
    mortgage.actualDtiRatio !== null
      ? `${formatPercentES(mortgage.actualDtiRatio, 1)} (límite ${formatPercentES(state.mortgage.maxDtiRatio, 0)})`
      : 'No calculable (ingresos <= 0)',
    'Resultado'
  );
  drawKeyValueRow(
    'Efectivo inicial total necesario (entrada + gastos)',
    pdfEUR(mortgage.totalCashNeeded),
    'Resultado',
    true
  );
  drawKeyValueRow(
    mortgage.remainingSavings >= 0
      ? 'Ahorro restante tras la compra'
      : 'Déficit inicial de ahorro',
    mortgage.remainingSavings >= 0
      ? pdfEUR(mortgage.remainingSavings)
      : `-${pdfEUR(Math.abs(mortgage.remainingSavings))}`,
    'Resultado'
  );
  drawKeyValueRow(
    'Tiempo estimado para alcanzar objetivo de ahorro',
    savings.targetAlreadyReached
      ? 'Objetivo ya cubierto'
      : savings.monthsToTarget !== null
        ? `${formatMonthsDuration(savings.monthsToTarget)} (${savings.estimatedCompletionLabel})`
        : 'No alcanzable en 50 años',
    'Resultado'
  );

  y += 3;

  // 2. Simulación hipotecaria
  drawSectionHeader(
    '2. Simulación hipotecaria (Sistema de amortización francés)',
    'Separación explícita entre tus datos, los supuestos de cálculo y los resultados'
  );

  drawKeyValueRow(
    'Ingresos netos mensuales del hogar',
    pdfEUR(state.mortgage.monthlyNetIncome),
    'Dato usuario'
  );
  drawKeyValueRow(
    'Deudas mensuales vigentes',
    pdfEUR(state.mortgage.existingMonthlyDebt),
    'Dato usuario'
  );
  drawKeyValueRow(
    'Ahorros disponibles',
    pdfEUR(state.mortgage.availableSavings),
    'Dato usuario'
  );
  drawKeyValueRow(
    'Financiación / Plazo / Interés anual',
    `${formatPercentES(state.mortgage.financingPercentage, 0)} · ${state.mortgage.durationYears} años · ${formatPercentES(state.mortgage.annualInterestRate, 2)}`,
    'Dato usuario'
  );
  drawKeyValueRow(
    'Ratio máximo de endeudamiento',
    formatPercentES(state.mortgage.maxDtiRatio, 0),
    'Supuesto editable'
  );
  drawKeyValueRow(
    'Porcentaje estimado de gastos de compra',
    formatPercentES(state.mortgage.estimatedExpenseRate, 2),
    'Supuesto editable'
  );
  drawKeyValueRow(
    'Importe de hipoteca solicitado',
    pdfEUR(mortgage.loanAmount),
    'Resultado'
  );
  drawKeyValueRow(
    'Hipoteca máxima según ingresos (DTI)',
    pdfEUR(mortgage.maxAffordableMortgage),
    'Resultado'
  );
  drawKeyValueRow(
    'Presupuesto máximo equilibrado de vivienda',
    pdfEUR(mortgage.maxAffordablePropertyOverall),
    'Resultado',
    true
  );
  drawKeyValueRow(
    'Entrada necesaria + Gastos estimados',
    `${pdfEUR(mortgage.requiredDownPayment)} + ${pdfEUR(mortgage.estimatedPurchaseExpenses)}`,
    'Resultado'
  );
  drawKeyValueRow(
    'Intereses totales estimados en la vida del préstamo',
    pdfEUR(mortgage.totalInterestPaid),
    'Resultado'
  );

  y += 3;

  // 3. Gastos e impuestos de compraventa
  drawSectionHeader(
    '3. Estimación de impuestos y gastos de compraventa',
    `Región seleccionada: ${state.purchaseCosts.community} · ${state.purchaseCosts.propertyType === 'second-hand' ? 'Segunda mano' : 'Obra nueva'}`
  );

  drawKeyValueRow(
    'Precio de compraventa analizado (Gastos)',
    pdfEUR(state.purchaseCosts.propertyPrice),
    'Dato usuario'
  );
  drawKeyValueRow(
    costs.primaryTaxLabel,
    pdfEUR(costs.primaryTaxAmount),
    'Supuesto editable'
  );
  if (costs.secondaryTaxLabel) {
    drawKeyValueRow(
      costs.secondaryTaxLabel,
      pdfEUR(costs.secondaryTaxAmount),
      'Supuesto editable'
    );
  }
  drawKeyValueRow(
    'Notaría + Registro + Tasación + Gestoría + Otros',
    `${pdfEUR(state.purchaseCosts.notaryFee)} + ${pdfEUR(state.purchaseCosts.registryFee)} + ${pdfEUR(state.purchaseCosts.appraisalFee)} + ${pdfEUR(state.purchaseCosts.agencyFee)} + ${pdfEUR(state.purchaseCosts.otherFees)}`,
    'Supuesto editable'
  );
  drawKeyValueRow(
    'Total gastos e impuestos estimados',
    `${pdfEUR(costs.totalPurchaseCosts)} (${formatPercentES(costs.effectiveCostPercentage, 2)})`,
    'Resultado',
    true
  );
  drawKeyValueRow(
    'Presupuesto total de la operación (vivienda + gastos)',
    pdfEUR(costs.totalOperationBudget),
    'Resultado'
  );

  y += 3;

  // 4. Simulador de ahorro
  drawSectionHeader(
    '4. Plan de ahorro y fecha objetivo',
    'Capitalización mensual compuesta según rentabilidad anual esperada'
  );

  drawKeyValueRow(
    'Ahorro inicial actual',
    pdfEUR(state.savings.currentSavings),
    'Dato usuario'
  );
  drawKeyValueRow(
    'Aportación mensual actual',
    `${pdfEUR(state.savings.monthlySavings)} / mes`,
    'Dato usuario'
  );
  drawKeyValueRow(
    'Rentabilidad anual estimada',
    formatPercentES(state.savings.annualInterestRate, 2),
    'Supuesto editable'
  );
  drawKeyValueRow(
    'Objetivo de ahorro',
    pdfEUR(state.savings.targetAmount),
    'Dato usuario'
  );
  drawKeyValueRow(
    'Fecha deseada de compra',
    `${state.savings.targetDate} (${formatMonthsDuration(savings.monthsUntilSelectedDate)})`,
    'Dato usuario'
  );
  drawKeyValueRow(
    'Ahorro mensual necesario para cumplir tu fecha',
    `${pdfEUR(savings.requiredMonthlySavingsForDate, 0)} / mes`,
    'Resultado',
    true
  );
  drawKeyValueRow(
    'Saldo proyectado en la fecha deseada',
    pdfEUR(savings.projectedBalanceAtSelectedDate),
    'Resultado'
  );

  y += 4;

  // 5. Limitaciones y aviso legal
  drawSectionHeader(
    '5. Limitaciones del cálculo y aviso legal',
    'Lectura obligatoria antes de tomar decisiones financieras'
  );

  const disclaimerParagraphs = [
    '• Carácter orientativo: Todos los importes mostrados son estimaciones matemáticas basadas exclusivamente en los datos y supuestos configurables introducidos por el usuario.',
    '• Sin validez fiscal ni bancaria: Los tipos de ITP, IVA y AJD varían según la normativa vigente de cada Comunidad Autónoma y posibles bonificaciones personales. Los aranceles notariales y registrales son aproximados.',
    '• Condiciones constantes: La simulación hipotecaria supone un tipo de interés constante durante todo el plazo (no modela revisiones de Euríbor, comisiones de apertura ni productos vinculados).',
    '• Independencia: FinanTool no es una entidad financiera, no intermedia préstamos ni ofrece ofertas vinculantes. Verifica siempre tus cifras con una notaría, asesor fiscal o mediante una ficha FEIN bancaria oficial.',
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);

  for (const para of disclaimerParagraphs) {
    const lines = doc.splitTextToSize(para, contentWidth) as string[];
    ensureSpace(lines.length * 4 + 2);
    doc.text(lines, margin, y);
    y += lines.length * 4 + 1.5;
  }

  // Pie de página en todas las páginas
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `FinanTool · Informe informativo generado el ${generatedAt}`,
      margin,
      pageHeight - 8
    );
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - margin, pageHeight - 8, {
      align: 'right',
    });
  }

  const fileDate = new Date().toISOString().slice(0, 10);
  doc.save(`FinanTool-Informe-${fileDate}.pdf`);
}
