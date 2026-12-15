import { jsPDF } from 'jspdf';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';
import {
  calculateMortgageAffordability,
  calculatePurchaseCosts,
  calculateSavingsSimulation,
  formatMonthsDuration,
  formatNumberES,
  formatPercentES,
} from './finance';
import {
  MAX_COMPARED_PROPERTIES,
  SavedScenarioRecord,
  calculatePropertyScenario,
} from './scenarios';

export interface KitChecklistItem {
  id: string;
  title: string;
  detail: string;
}

export interface KitChecklistSection {
  id:
    | 'financial_prep'
    | 'mortgage_docs'
    | 'property_visit'
    | 'pre_signing';
  number: string;
  title: string;
  subtitle: string;
  items: KitChecklistItem[];
}

export const KIT_CHECKLIST_SECTIONS: KitChecklistSection[] = [
  {
    id: 'financial_prep',
    number: '01',
    title: 'Checklist de preparación financiera',
    subtitle: 'Comprobaciones previas antes de solicitar ofertas vinculantes o entregar una señal.',
    items: [
      {
        id: 'fp-dti',
        title: 'Mantener el endeudamiento total por debajo del 30 % - 35 %',
        detail:
          'Suma la futura cuota hipotecaria y cualquier préstamo personal o financiación de coche vigente sobre tus ingresos netos mensuales.',
      },
      {
        id: 'fp-buffer',
        title: 'Reservar un colchón de emergencia tras la firma',
        detail:
          'Evita agotar el 100 % de tus ahorros en la entrada e impuestos; conserva al menos entre 3 y 6 meses de gastos fijos.',
      },
      {
        id: 'fp-debts',
        title: 'Cancelar tarjetas revolving o microcréditos antes del estudio',
        detail:
          'Incluso cuotas pequeñas reducen el capital máximo concedido por el banco y penalizan la evaluación de riesgo.',
      },
      {
        id: 'fp-cirbe',
        title: 'Revisar tu historial gratuito en la CIRBE del Banco de España',
        detail:
          'Comprueba que no figuran avales antiguos ni riesgos mal declarados antes de iniciar la solicitud hipotecaria.',
      },
      {
        id: 'fp-stress',
        title: 'Simular un escenario de estrés (+1,5 % en tipo de interés)',
        detail:
          'Si valoras hipoteca variable o mixta, verifica que seguirías cómodo si el tipo subiese tras el tramo fijo.',
      },
      {
        id: 'fp-liquidity',
        title: 'Consolidar la liquidez en una cuenta disponible con 30 días de margen',
        detail:
          'Facilita la trazabilidad de origen de fondos (PBC) y evita demoras al emitir el cheque bancario o transferencia OMF.',
      },
    ],
  },
  {
    id: 'mortgage_docs',
    number: '02',
    title: 'Checklist de documentación hipotecaria',
    subtitle: 'Carpeta ordenada para agilizar el estudio en varias entidades y comparar FEIN en igualdad.',
    items: [
      {
        id: 'md-id',
        title: 'DNI o NIE en vigor de todos los titulares',
        detail: 'Digitalizado por ambas caras con fecha de validez posterior a la firma prevista.',
      },
      {
        id: 'md-payslips',
        title: 'Últimas 3 a 6 nóminas completas (cuenta ajena)',
        detail: 'Incluye pagas extras o justificantes de variables si conforman parte estable de tus ingresos.',
      },
      {
        id: 'md-irpf',
        title: 'Última Declaración de la Renta (IRPF) presentada',
        detail: 'Con código seguro de verificación (CSV) de la Agencia Tributaria para validar rendimientos netos.',
      },
      {
        id: 'md-worklife',
        title: 'Informe de Vida Laboral actualizado',
        detail: 'Descargable al instante desde la sede electrónica de la Seguridad Social.',
      },
      {
        id: 'md-selfemployed',
        title: 'Documentación adicional de autónomos (si aplica)',
        detail: 'Últimos 4 trimestres de IVA (303) e IRPF (130), resumen anual 390 y recibos RETA.',
      },
      {
        id: 'md-bank',
        title: 'Extractos bancarios de los últimos 6 meses',
        detail: 'De las cuentas principales donde recibes nómina y mantienes el ahorro para la entrada.',
      },
      {
        id: 'md-loans',
        title: 'Últimos recibos de préstamos o alquiler actual',
        detail: 'Permite acreditar puntualidad en pagos y cierre de préstamos que venzan pronto.',
      },
      {
        id: 'md-property',
        title: 'Nota Simple y contrato de reserva o arras del inmueble',
        detail: 'Imprescindible una vez elegida la vivienda para encargar la tasación homologada.',
      },
    ],
  },
  {
    id: 'property_visit',
    number: '03',
    title: 'Checklist de visita a viviendas',
    subtitle: 'Aspectos técnicos y de edificio que condicionan el coste real tras comprar.',
    items: [
      {
        id: 'pv-orientation',
        title: 'Orientación, luz natural y ventilación cruzada',
        detail: 'Comprueba horas de sol directo y si da a calle principal o patio interior.',
      },
      {
        id: 'pv-damp',
        title: 'Ausencia de humedades, condensaciones y fisuras',
        detail: 'Revisa esquinas superiores, bajos de ventanas, rodapiés y techos bajo cuartos húmedos de vecinos.',
      },
      {
        id: 'pv-windows',
        title: 'Carpintería exterior y aislamiento térmico/acústico',
        detail: 'Verifica rotura de puente térmico, doble acristalamiento y cajas de persianas sin corrientes.',
      },
      {
        id: 'pv-installations',
        title: 'Cuadro eléctrico, presión de agua y sistema de climatización',
        detail: 'Abre varios grifos simultáneamente y pregunta antigüedad de caldera, radiadores o bomba de calor.',
      },
      {
        id: 'pv-building',
        title: 'Estado del portal, fachada, ascensor y últimas actas',
        detail: 'Pregunta expresamente por ITE/IEE pasada y si hay derramas aprobadas o pendientes de votación.',
      },
      {
        id: 'pv-community',
        title: 'Cuota mensual de comunidad, IBI anual y Certificado Energético',
        detail: 'Pide importes verificables por escrito para incorporarlos a tu presupuesto mensual real.',
      },
    ],
  },
  {
    id: 'pre_signing',
    number: '07',
    title: 'Lista de comprobaciones antes de firmar',
    subtitle: 'Control jurídico y bancario previo a arras y escritura pública ante notario.',
    items: [
      {
        id: 'ps-notasimple',
        title: 'Solicitar Nota Simple registral actualizada',
        detail:
          'Verifica titularidad real de los vendedores, superficie inscrita, posibles hipotecas previas, embargos o afecciones fiscales.',
      },
      {
        id: 'ps-arras-cond',
        title: 'Revisar cláusula de financiación y plazos en arras',
        detail:
          'Asegura un plazo realista (al menos 45-60 días) y, si es posible, condición resolutoria por denegación bancaria.',
      },
      {
        id: 'ps-debtzero',
        title: 'Exigir certificado de deuda cero de la comunidad',
        detail: 'Emitido por el administrador o secretario-presidente con fecha cercana a la notaría.',
      },
      {
        id: 'ps-ibi',
        title: 'Confirmar pago del último IBI y tasa de basuras',
        detail: 'Solicita justificantes al corriente de pago y lecturas finales de agua, luz y gas.',
      },
      {
        id: 'ps-fein',
        title: 'Analizar la FEIN y FIAE con al menos 10 días de antelación',
        detail:
          'Según la Ley de Crédito Inmobiliario (LCCI), tienes derecho a revisar condiciones definitivas, comisiones y vinculaciones.',
      },
      {
        id: 'ps-notary-act',
        title: 'Acudir al Acta de Transparencia notarial previa',
        detail:
          'El notario elegido por el comprador comprueba gratis que comprendes cláusulas, TAE y escenarios de cuota.',
      },
      {
        id: 'ps-payment',
        title: 'Confirmar medio de pago y provisión de fondos final',
        detail: 'Coordina con la gestoría cheque nominativo o transferencia OMF y cancelación registral si existe carga previa.',
      },
    ],
  },
];

export interface ComparisonTemplateRow {
  label: string;
  propertyPrice: number | null;
  downPayment: number | null;
  expenses: number | null;
  loanAmount: number | null;
  monthlyPayment: number | null;
  interestRate: number | null;
  durationYears: number | null;
  totalCost: number | null;
  isBlank: boolean;
}

export function buildPropertyComparisonTemplateRows(
  comparedScenarios: SavedScenarioRecord[]
): ComparisonTemplateRow[] {
  const filled: ComparisonTemplateRow[] = comparedScenarios
    .slice(0, MAX_COMPARED_PROPERTIES)
    .map((rec) => {
      const calc = calculatePropertyScenario(rec.input);
      return {
        label: rec.input.name,
        propertyPrice: rec.input.propertyPrice,
        downPayment: rec.input.downPaymentAvailable,
        expenses: calc.estimatedExpenses,
        loanAmount: calc.loanAmount,
        monthlyPayment: calc.monthlyPayment,
        interestRate: rec.input.annualInterestRate,
        durationYears: rec.input.durationYears,
        totalCost: calc.totalEstimatedCost,
        isBlank: false,
      };
    });

  while (filled.length < MAX_COMPARED_PROPERTIES) {
    filled.push({
      label: `Vivienda ${filled.length + 1} (por rellenar)`,
      propertyPrice: null,
      downPayment: null,
      expenses: null,
      loanAmount: null,
      monthlyPayment: null,
      interestRate: null,
      durationYears: null,
      totalCost: null,
      isBlank: true,
    });
  }

  return filled;
}

export interface PurchaseBudgetRow {
  concept: string;
  category: 'Inmueble' | 'Impuestos' | 'Aranceles y gestión' | 'Financiación' | 'Resumen liquidez';
  estimatedEur: number;
  notes: string;
}

export function buildPurchaseBudgetTemplateRows(
  state: FinanToolPersistedState
): PurchaseBudgetRow[] {
  const costs = calculatePurchaseCosts(state.purchaseCosts);
  const mortgageForBudget = calculateMortgageAffordability({
    ...state.mortgage,
    propertyPrice: state.purchaseCosts.propertyPrice,
  });
  const loanForBudgetPrice = mortgageForBudget.loanAmount;
  const downPaymentForBudgetPrice = mortgageForBudget.requiredDownPayment;
  const totalCashForBudget = downPaymentForBudgetPrice + costs.totalPurchaseCosts;

  return [
    {
      concept: 'Precio de compraventa de la vivienda',
      category: 'Inmueble',
      estimatedEur: state.purchaseCosts.propertyPrice,
      notes: `${state.purchaseCosts.propertyType === 'second-hand' ? 'Segunda mano' : 'Obra nueva'} · ${state.purchaseCosts.community}`,
    },
    {
      concept: costs.primaryTaxLabel,
      category: 'Impuestos',
      estimatedEur: costs.primaryTaxAmount,
      notes: 'Supuesto fiscal configurable según comunidad autónoma y bonificaciones.',
    },
    ...(costs.secondaryTaxLabel
      ? [
          {
            concept: costs.secondaryTaxLabel,
            category: 'Impuestos' as const,
            estimatedEur: costs.secondaryTaxAmount,
            notes: 'Aplicable en obra nueva sobre escritura.',
          },
        ]
      : []),
    {
      concept: 'Notaría',
      category: 'Aranceles y gestión',
      estimatedEur: state.purchaseCosts.notaryFee,
      notes: 'Arancel orientativo de escritura de compraventa.',
    },
    {
      concept: 'Registro de la Propiedad',
      category: 'Aranceles y gestión',
      estimatedEur: state.purchaseCosts.registryFee,
      notes: 'Inscripción de titularidad.',
    },
    {
      concept: 'Tasación homologada',
      category: 'Aranceles y gestión',
      estimatedEur: state.purchaseCosts.appraisalFee,
      notes: 'Exigida por la entidad si solicitas hipoteca.',
    },
    {
      concept: 'Gestoría y tramitación',
      category: 'Aranceles y gestión',
      estimatedEur: state.purchaseCosts.agencyFee,
      notes: 'Liquidación de impuestos e inscripción.',
    },
    {
      concept: 'Otros gastos iniciales (mudanza / altas / pequeños ajustes)',
      category: 'Aranceles y gestión',
      estimatedEur: state.purchaseCosts.otherFees,
      notes: 'Partida editable para no quedar sin margen.',
    },
    {
      concept: `Financiación hipotecaria estimada (${formatPercentES(
        state.mortgage.financingPercentage,
        state.mortgage.financingPercentage % 1 === 0 ? 0 : 2
      )})`,
      category: 'Financiación',
      estimatedEur: loanForBudgetPrice,
      notes: `Cuota orientativa sobre este importe (${formatNumberES(state.mortgage.annualInterestRate, 2)} %, ${state.mortgage.durationYears} años): ${formatNumberES(mortgageForBudget.monthlyPayment, 2)} EUR/mes`,
    },
    {
      concept: 'Entrada + Gastos totales (Liquidez necesaria)',
      category: 'Resumen liquidez',
      estimatedEur: totalCashForBudget,
      notes: 'Importe que debes aportar con ahorro propio antes de firmar.',
    },
  ];
}

export interface DownPaymentPlanMilestone {
  percent: number;
  label: string;
  targetBalanceEur: number;
  status: 'Alcanzado' | 'Pendiente';
}

export interface DownPaymentSavingsPlan {
  targetCashNeededEur: number;
  currentSavingsEur: number;
  remainingToSaveEur: number;
  monthlySavingsEur: number;
  requiredMonthlyForDateEur: number;
  targetDate: string;
  estimatedCompletionLabel: string;
  monthsToTarget: number | null;
  milestones: DownPaymentPlanMilestone[];
  practicalRules: string[];
}

export function buildDownPaymentSavingsPlan(
  state: FinanToolPersistedState
): DownPaymentSavingsPlan {
  const mortgage = calculateMortgageAffordability(state.mortgage);
  const targetCash = Math.max(state.savings.targetAmount, mortgage.totalCashNeeded);
  const savings = calculateSavingsSimulation({
    ...state.savings,
    targetAmount: targetCash,
  });
  const current = state.savings.currentSavings;
  const remaining = Math.max(0, targetCash - current);

  const milestones: DownPaymentPlanMilestone[] = [25, 50, 75, 100].map((pct) => {
    const amount = (targetCash * pct) / 100;
    return {
      percent: pct,
      label:
        pct === 100
          ? '100 % · Liquidez completa (entrada + impuestos + gastos)'
          : `${pct} % del objetivo de compra`,
      targetBalanceEur: amount,
      status: current >= amount ? 'Alcanzado' : 'Pendiente',
    };
  });

  return {
    targetCashNeededEur: targetCash,
    currentSavingsEur: current,
    remainingToSaveEur: remaining,
    monthlySavingsEur: state.savings.monthlySavings,
    requiredMonthlyForDateEur: savings.requiredMonthlySavingsForDate,
    targetDate: state.savings.targetDate,
    estimatedCompletionLabel: savings.estimatedCompletionLabel,
    monthsToTarget: savings.monthsToTarget,
    milestones,
    practicalRules: [
      'Automatiza la transferencia mensual al fondo de entrada el mismo día que cobras la nómina.',
      'Mantén el fondo de vivienda separado de tu cuenta de gasto diario y de tu colchón de emergencia.',
      'Destina el 50 %-70 % de pagas extras o devoluciones de IRPF a acelerar el hito siguiente.',
      'Prioriza cuentas remuneradas o depósitos sin riesgo de pérdida de capital si compras en menos de 3 años.',
    ],
  };
}

function pdfEUR(value: number, decimals = 0): string {
  return `${formatNumberES(value, decimals)} EUR`;
}

export function buildHomebuyerKitPdfDocument(
  state: FinanToolPersistedState,
  comparedScenarios: SavedScenarioRecord[]
): jsPDF {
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

  const drawSectionTitle = (num: string, title: string, subtitle?: string) => {
    ensureSpace(18);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageWidth - margin, y);
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(11, 27, 50);
    doc.text(`${num}. ${title}`, margin, y);
    y += 5;
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      const lines = doc.splitTextToSize(subtitle, contentWidth);
      doc.text(lines, margin, y);
      y += lines.length * 4 + 2;
    }
  };

  const drawChecklistBlock = (section: KitChecklistSection) => {
    drawSectionTitle(section.number, section.title, section.subtitle);
    for (const item of section.items) {
      const detailLines = doc.splitTextToSize(item.detail, contentWidth - 9);
      ensureSpace(7 + detailLines.length * 4);
      doc.setDrawColor(148, 163, 184);
      doc.rect(margin, y - 3, 3.4, 3.4);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(11, 27, 50);
      doc.text(item.title, margin + 6, y);
      y += 4.3;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(detailLines, margin + 6, y);
      y += detailLines.length * 3.9 + 2.5;
    }
    y += 2;
  };

  // Portada compacta
  doc.setFillColor(11, 27, 50);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('FinanTool · Kit Completo de Compra de Vivienda', margin, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  const generatedAt = new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'long',
  }).format(new Date());
  doc.text(
    `Checklists, plantillas financieras y plan de ahorro personalizados · ${generatedAt}`,
    margin,
    24
  );

  y = 44;

  // 01, 02, 03 Checklists
  drawChecklistBlock(KIT_CHECKLIST_SECTIONS[0]);
  drawChecklistBlock(KIT_CHECKLIST_SECTIONS[1]);
  drawChecklistBlock(KIT_CHECKLIST_SECTIONS[2]);

  // 04 Plantilla de comparación de inmuebles
  const compRows = buildPropertyComparisonTemplateRows(comparedScenarios);
  drawSectionTitle(
    '04',
    'Plantilla de comparación de inmuebles',
    'Incluye tus escenarios activos del comparador y filas en blanco para visitas nuevas.'
  );
  for (const row of compRows) {
    const summaryLine = row.isBlank
      ? 'Precio: ________ EUR  |  Entrada: ________ EUR  |  Cuota: ________ EUR/mes  |  Coste total: ________ EUR'
      : `Precio: ${pdfEUR(row.propertyPrice ?? 0)}  |  Entrada: ${pdfEUR(row.downPayment ?? 0)}  |  Gastos: ${pdfEUR(row.expenses ?? 0)}  |  Cuota: ${pdfEUR(row.monthlyPayment ?? 0, 2)}/mes  |  Coste total: ${pdfEUR(row.totalCost ?? 0)}`;
    const summaryLines = doc.splitTextToSize(summaryLine, contentWidth - 4);
    const boxHeight = 7 + summaryLines.length * 3.8;
    ensureSpace(boxHeight + 4);
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y - 3.5, contentWidth, boxHeight, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(11, 27, 50);
    doc.text(doc.splitTextToSize(row.label, contentWidth - 4)[0], margin + 2, y);
    y += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(summaryLines, margin + 2, y);
    y += summaryLines.length * 3.8 + 3;
  }

  // 05 Plantilla de presupuesto de compraventa
  const budgetRows = buildPurchaseBudgetTemplateRows(state);
  drawSectionTitle(
    '05',
    'Plantilla de presupuesto de compraventa',
    'Pre-rellenada con tus parámetros actuales de gastos e hipoteca para revisar antes de ofertar.'
  );
  for (const item of budgetRows) {
    const conceptText = `${item.concept} (${item.category})`;
    const conceptLines = doc.splitTextToSize(conceptText, contentWidth - 36);
    const notesLines = doc.splitTextToSize(item.notes, contentWidth - 8);
    ensureSpace(conceptLines.length * 4 + notesLines.length * 3.6 + 3);
    doc.setFont('helvetica', item.category === 'Resumen liquidez' ? 'bold' : 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(11, 27, 50);
    doc.text(conceptLines, margin, y);
    doc.text(pdfEUR(item.estimatedEur), pageWidth - margin, y, { align: 'right' });
    y += conceptLines.length * 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(notesLines, margin, y);
    y += notesLines.length * 3.6 + 2;
  }

  // 06 Plan de ahorro para la entrada
  const plan = buildDownPaymentSavingsPlan(state);
  drawSectionTitle(
    '06',
    'Plan de ahorro para la entrada',
    'Hoja de ruta mensual con hitos progresivos para reunir la liquidez inicial necesaria.'
  );
  ensureSpace(24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(11, 27, 50);
  doc.text(
    `Objetivo de liquidez: ${pdfEUR(plan.targetCashNeededEur)}  |  Ahorro actual: ${pdfEUR(plan.currentSavingsEur)}  |  Pendiente: ${pdfEUR(plan.remainingToSaveEur)}`,
    margin,
    y
  );
  y += 5;
  doc.text(
    `Ritmo actual: ${pdfEUR(plan.monthlySavingsEur)}/mes  |  Plazo estimado: ${
      plan.monthsToTarget !== null ? formatMonthsDuration(plan.monthsToTarget) : plan.estimatedCompletionLabel
    }  |  Meta ${plan.targetDate}: ${pdfEUR(plan.requiredMonthlyForDateEur)}/mes`,
    margin,
    y
  );
  y += 6;

  for (const ms of plan.milestones) {
    ensureSpace(6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`${ms.label} — [${ms.status}]`, margin + 2, y);
    doc.text(pdfEUR(ms.targetBalanceEur), pageWidth - margin, y, { align: 'right' });
    y += 5;
  }
  y += 2;
  for (const rule of plan.practicalRules) {
    const rLines = doc.splitTextToSize(`• ${rule}`, contentWidth - 4);
    ensureSpace(rLines.length * 4 + 2);
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(rLines, margin + 2, y);
    y += rLines.length * 3.8 + 1.5;
  }

  // 07 Lista de comprobaciones antes de firmar
  drawChecklistBlock(KIT_CHECKLIST_SECTIONS[3]);

  // Nota final
  ensureSpace(14);
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const disclaimer = doc.splitTextToSize(
    'Aviso informativo: este kit es material de apoyo para planificación financiera personal. No sustituye asesoramiento jurídico, fiscal o notarial oficial ni constituye oferta hipotecaria vinculante.',
    contentWidth
  );
  doc.text(disclaimer, margin, y);

  return doc;
}

export function downloadHomebuyerKitPdf(
  state: FinanToolPersistedState,
  comparedScenarios: SavedScenarioRecord[]
): void {
  const doc = buildHomebuyerKitPdfDocument(state, comparedScenarios);
  const datePart = new Date().toISOString().slice(0, 10);
  doc.save(`FinanTool-Kit-Compra-${datePart}.pdf`);
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  if (raw.includes(';') || raw.includes('"') || raw.includes('\n') || raw.includes('\r')) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function csvDecimal(value: number, decimals = 2): string {
  return (Number.isFinite(value) ? value : 0).toFixed(decimals).replace('.', ',');
}

export function buildHomebuyerKitCsvTemplates(
  state: FinanToolPersistedState,
  comparedScenarios: SavedScenarioRecord[]
): string {
  const rows: string[] = [];
  const pushRow = (cells: (string | number)[]) => {
    rows.push(cells.map(escapeCsvCell).join(';'));
  };

  pushRow(['FINANTOOL - PLANTILLAS DEL KIT DE COMPRA DE VIVIENDA']);
  pushRow([]);

  // Plantilla 4: Comparación de inmuebles
  pushRow(['1. PLANTILLA DE COMPARACION DE INMUEBLES']);
  pushRow([
    'Inmueble / Escenario',
    'Precio de compra (EUR)',
    'Entrada disponible (EUR)',
    'Gastos e impuestos (EUR)',
    'Importe hipoteca (EUR)',
    'Cuota mensual (EUR)',
    'Tipo de interes (%)',
    'Plazo (anos)',
    'Coste total estimado (EUR)',
    'Comunidad mensual (EUR)',
    'IBI anual (EUR)',
    'Notas de visita',
  ]);
  for (const item of buildPropertyComparisonTemplateRows(comparedScenarios)) {
    pushRow([
      item.label,
      item.propertyPrice !== null ? csvDecimal(item.propertyPrice, 2) : '',
      item.downPayment !== null ? csvDecimal(item.downPayment, 2) : '',
      item.expenses !== null ? csvDecimal(item.expenses, 2) : '',
      item.loanAmount !== null ? csvDecimal(item.loanAmount, 2) : '',
      item.monthlyPayment !== null ? csvDecimal(item.monthlyPayment, 2) : '',
      item.interestRate !== null ? csvDecimal(item.interestRate, 2) : '',
      item.durationYears !== null ? item.durationYears : '',
      item.totalCost !== null ? csvDecimal(item.totalCost, 2) : '',
      '',
      '',
      '',
    ]);
  }

  pushRow([]);

  // Plantilla 5: Presupuesto de compraventa
  pushRow(['2. PLANTILLA DE PRESUPUESTO DE COMPRAVENTA']);
  pushRow(['Concepto', 'Categoria', 'Importe estimado (EUR)', 'Importe real cerrado (EUR)', 'Observaciones']);
  for (const b of buildPurchaseBudgetTemplateRows(state)) {
    pushRow([b.concept, b.category, csvDecimal(b.estimatedEur, 2), '', b.notes]);
  }

  pushRow([]);

  // Plantilla 6: Plan de ahorro para la entrada
  const plan = buildDownPaymentSavingsPlan(state);
  pushRow(['3. PLAN DE AHORRO PARA LA ENTRADA']);
  pushRow(['Hito', 'Objetivo acumulado (EUR)', 'Estado actual', 'Fecha prevista']);
  for (const m of plan.milestones) {
    pushRow([m.label, csvDecimal(m.targetBalanceEur, 2), m.status, plan.targetDate]);
  }

  return `\uFEFF${rows.join('\r\n')}`;
}

export function downloadHomebuyerKitCsvTemplates(
  state: FinanToolPersistedState,
  comparedScenarios: SavedScenarioRecord[]
): void {
  const csv = buildHomebuyerKitCsvTemplates(state, comparedScenarios);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const datePart = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `FinanTool-Kit-Plantillas-Excel-${datePart}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildHomebuyerKitTxt(
  state: FinanToolPersistedState,
  comparedScenarios: SavedScenarioRecord[]
): string {
  const lines: string[] = [];
  lines.push('====================================================================');
  lines.push('FINANTOOL — KIT COMPLETO DE COMPRA DE VIVIENDA');
  lines.push('====================================================================');
  lines.push('');

  for (const sec of KIT_CHECKLIST_SECTIONS) {
    lines.push(`${sec.number}. ${sec.title.toUpperCase()}`);
    lines.push(sec.subtitle);
    lines.push('--------------------------------------------------------------------');
    for (const item of sec.items) {
      lines.push(`[ ] ${item.title}`);
      lines.push(`    ${item.detail}`);
    }
    lines.push('');
  }

  lines.push('04. PLANTILLA DE COMPARACION DE INMUEBLES');
  lines.push('--------------------------------------------------------------------');
  for (const row of buildPropertyComparisonTemplateRows(comparedScenarios)) {
    lines.push(
      row.isBlank
        ? `- ${row.label}: Precio ____ EUR | Entrada ____ EUR | Cuota ____ EUR/mes | Total ____ EUR`
        : `- ${row.label}: Precio ${pdfEUR(row.propertyPrice ?? 0)} | Entrada ${pdfEUR(row.downPayment ?? 0)} | Gastos ${pdfEUR(row.expenses ?? 0)} | Hipoteca ${pdfEUR(row.loanAmount ?? 0)} | Cuota ${pdfEUR(row.monthlyPayment ?? 0, 2)}/mes | Coste total ${pdfEUR(row.totalCost ?? 0)}`
    );
  }
  lines.push('');

  lines.push('05. PLANTILLA DE PRESUPUESTO DE COMPRAVENTA');
  lines.push('--------------------------------------------------------------------');
  for (const b of buildPurchaseBudgetTemplateRows(state)) {
    lines.push(`- ${b.concept}: ${pdfEUR(b.estimatedEur)} (${b.notes})`);
  }
  lines.push('');

  const plan = buildDownPaymentSavingsPlan(state);
  lines.push('06. PLAN DE AHORRO PARA LA ENTRADA');
  lines.push('--------------------------------------------------------------------');
  lines.push(`Objetivo liquidez inicial: ${pdfEUR(plan.targetCashNeededEur)}`);
  lines.push(`Ahorro actual: ${pdfEUR(plan.currentSavingsEur)}`);
  lines.push(`Pendiente por ahorrar: ${pdfEUR(plan.remainingToSaveEur)}`);
  lines.push(`Ahorro mensual actual: ${pdfEUR(plan.monthlySavingsEur)}/mes`);
  lines.push(`Ahorro mensual necesario para ${plan.targetDate}: ${pdfEUR(plan.requiredMonthlyForDateEur)}/mes`);
  for (const ms of plan.milestones) {
    lines.push(`  [${ms.status === 'Alcanzado' ? 'x' : ' '}] ${ms.label}: ${pdfEUR(ms.targetBalanceEur)}`);
  }
  lines.push('');
  lines.push('Aviso informativo: documento orientativo sin validez fiscal ni vinculacion bancaria.');
  return lines.join('\n');
}

export function downloadHomebuyerKitTxt(
  state: FinanToolPersistedState,
  comparedScenarios: SavedScenarioRecord[]
): void {
  const txt = buildHomebuyerKitTxt(state, comparedScenarios);
  const blob = new Blob([txt], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const datePart = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `FinanTool-Kit-Checklists-${datePart}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
