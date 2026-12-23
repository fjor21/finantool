import { jsPDF } from 'jspdf';
import {
  HOMEBUYER_9_STAGES,
  TOTAL_9_STAGE_TASKS,
  analyzePropertyPurchase,
  evaluatePurchaseViability,
  simulateAdvancedMortgage,
  simulateEarlyRepayment,
  simulateRateStressTest,
  type HomebuyerWorkspaceState,
} from './homebuyerKitEngine';

function eur(v: number, decimals = 0): string {
  const safe = Number.isFinite(v) ? v : 0;
  return `${new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe)} EUR`;
}

function pct(v: number, decimals = 1): string {
  const safe = Number.isFinite(v) ? v : 0;
  return `${new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe)} %`;
}

export function exportHomebuyerFinalReportPdf(
  workspace: HomebuyerWorkspaceState
): void {
  const analysis = analyzePropertyPurchase(workspace.activeProperty, workspace.buyer);
  const viability = evaluatePurchaseViability(analysis, workspace.buyer);
  const activeRate =
    workspace.activeProperty.mortgageModality === 'variable'
      ? workspace.activeProperty.euriborPercent +
        workspace.activeProperty.variableSpreadPercent
      : workspace.activeProperty.fixedRatePercent;
  const stressScenarios = simulateRateStressTest({
    loanAmount: analysis.loanAmount,
    baseAnnualRatePercent: activeRate,
    durationYears: workspace.activeProperty.durationYears,
    monthlyNetIncome: workspace.buyer.monthlyNetHouseholdIncome,
    otherMonthlyDebts: workspace.buyer.otherMonthlyDebts,
  });
  const earlyRepay = simulateEarlyRepayment({
    loanAmount: analysis.loanAmount,
    annualRatePercent: activeRate,
    durationYears: workspace.activeProperty.durationYears,
    lumpSum: workspace.earlyRepaymentAmount,
    atYear: workspace.earlyRepaymentAtYear,
  });

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const m = 15;
  const cw = pw - m * 2;
  let y = 18;

  const ensureSpace = (needed: number) => {
    if (y + needed > ph - 16) {
      doc.addPage();
      y = 18;
    }
  };

  const section = (num: string, title: string) => {
    ensureSpace(16);
    doc.setDrawColor(226, 232, 240);
    doc.line(m, y, pw - m, y);
    y += 5.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(11, 27, 50);
    doc.text(`${num}. ${title}`, m, y);
    y += 5.5;
  };

  const kvRow = (label: string, value: string, bold = false) => {
    ensureSpace(5.5);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(51, 65, 85);
    doc.text(label, m, y);
    doc.setTextColor(11, 27, 50);
    doc.text(value, pw - m, y, { align: 'right' });
    y += 4.8;
  };

  const paragraph = (text: string, size = 8.4, color: [number, number, number] = [71, 85, 105]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text, cw);
    ensureSpace(lines.length * 3.9 + 2);
    doc.text(lines, m, y);
    y += lines.length * 3.9 + 2;
  };

  // Editorial Cover Header
  doc.setFillColor(11, 27, 50);
  doc.rect(0, 0, pw, 36, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('FinanTool · Informe Final de Compra de Vivienda', m, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  const dateLabel = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long' }).format(
    new Date()
  );
  doc.text(
    `Homebuyer Kit · Dossier ejecutivo personalizado · ${dateLabel}`,
    m,
    23
  );
  doc.text(
    `Inmueble analizado: ${workspace.activeProperty.name || 'Vivienda principal'}`,
    m,
    30
  );

  y = 44;

  // 1. Resumen ejecutivo
  section('01', 'Resumen ejecutivo y veredicto de viabilidad');
  doc.setFillColor(248, 250, 252);
  const summaryLines = doc.splitTextToSize(viability.verdictSummary, cw - 6);
  const boxH = 12 + summaryLines.length * 3.9;
  ensureSpace(boxH + 3);
  doc.rect(m, y - 3, cw, boxH, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(11, 27, 50);
  doc.text(`Veredicto: ${viability.verdictTitle}`, m + 3, y + 2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(summaryLines, m + 3, y + 7.5);
  y += boxH + 4;

  kvRow('Precio vivienda analizada', eur(workspace.activeProperty.price), true);
  kvRow('Liquidez inicial total necesaria', eur(analysis.totalCashNeeded), true);
  kvRow('Liquidez restante tras la compra', eur(analysis.remainingLiquidityAfterPurchase));
  kvRow('Cuota hipotecaria inicial estimada', `${eur(analysis.initialMonthlyMortgagePayment, 2)}/mes`);
  kvRow('Coste mensual total vivienda (hipoteca + mantenimiento)', `${eur(analysis.totalMonthlyHousingOutflow, 2)}/mes`);
  kvRow('Ratio de esfuerzo total (DTI)', pct(analysis.dtiTotalDebtPercent, 1));
  kvRow('Precio máximo prudente recomendado', eur(viability.recommendedMaxPropertyPrice), true);

  // 2. Vivienda analizada
  section('02', 'Vivienda analizada y perfil del comprador');
  kvRow(
    'Ubicación y tipo',
    `${workspace.activeProperty.community}${workspace.activeProperty.municipality ? ` (${workspace.activeProperty.municipality})` : ''} · ${workspace.activeProperty.propertyType === 'new' ? 'Obra nueva' : 'Segunda mano'}`
  );
  kvRow(
    'Superficie y precio por m2',
    `${workspace.activeProperty.areaSqm} m2 · ${eur(analysis.pricePerSqm)}/m2 · ${workspace.activeProperty.bedrooms} hab.`
  );
  kvRow('Presupuesto de reforma estimado', eur(workspace.activeProperty.renovationBudget));
  kvRow('Honorarios de agencia comprador', eur(workspace.activeProperty.realEstateCommissionEur));
  kvRow('Ingresos netos mensuales del hogar', eur(workspace.buyer.monthlyNetHouseholdIncome));
  kvRow('Ahorro disponible aportado al estudio', eur(workspace.buyer.availableSavings));
  kvRow('Otras cuotas mensuales de deuda', eur(workspace.buyer.otherMonthlyDebts));

  // 3. Desglose de impuestos y gastos
  section('03', 'Desglose detallado de impuestos y gastos de compra');
  kvRow(analysis.closingCosts.primaryTaxLabel, eur(analysis.closingCosts.primaryTaxAmount));
  if (analysis.closingCosts.secondaryTaxLabel) {
    kvRow(analysis.closingCosts.secondaryTaxLabel, eur(analysis.closingCosts.secondaryTaxAmount));
  }
  kvRow('Notaría estimada', eur(analysis.closingCosts.notaryFee));
  kvRow('Registro de la Propiedad estimado', eur(analysis.closingCosts.registryFee));
  kvRow('Gestoría estimada', eur(analysis.closingCosts.agencyFee));
  kvRow('Tasación homologada estimada', eur(analysis.closingCosts.appraisalFee));
  kvRow('Total impuestos y gastos de cierre', eur(analysis.closingCosts.totalClosingCosts), true);
  paragraph(
    'Nota fiscal: los porcentajes regionales de ITP, IVA y AJD son valores de referencia orientativos y editables. Comprueba siempre tipos vigentes y posibles bonificaciones autonómicas antes de firmar.',
    7.8
  );

  // 4. Financiación y liquidez
  section('04', 'Estructura de financiación y liquidez');
  kvRow('Importe de hipoteca solicitado', `${eur(analysis.loanAmount)} (${pct(analysis.ltvPercent, 0)} LTV)`);
  kvRow('Entrada aportada sobre precio', eur(analysis.downPayment));
  kvRow('Intereses totales estimados del préstamo', eur(analysis.totalMortgageInterest));
  kvRow('Coste total integral de la operación', eur(analysis.totalOperationCost), true);
  kvRow('Colchón de liquidez post-compra', `${viability.postPurchaseCushionMonths.toFixed(1)} meses de gastos totales`);

  // 5. Escenarios hipotecarios, ofertas bancarias, estrés y amortización
  section('05', 'Escenarios hipotecarios, estrés de tipos y amortización');
  paragraph(
    `Modalidad activa: ${workspace.activeProperty.mortgageModality === 'fixed' ? 'Fija' : workspace.activeProperty.mortgageModality === 'mixed' ? `Mixta (${workspace.activeProperty.mixedFixedYears} años fijos)` : 'Variable'} a ${workspace.activeProperty.durationYears} años. Cuota inicial: ${eur(analysis.initialMonthlyMortgagePayment, 2)}/mes${workspace.activeProperty.mortgageModality === 'mixed' ? ` · Cuota tramo variable estimado: ${eur(analysis.postFixedMonthlyMortgagePayment, 2)}/mes` : ''}.`
  );

  if (workspace.bankOffers.length > 0) {
    paragraph('Comparativa de ofertas bancarias cargadas:', 8.5, [11, 27, 50]);
    for (const offer of workspace.bankOffers.slice(0, 5)) {
      const sim = simulateAdvancedMortgage({
        loanAmount: analysis.loanAmount,
        modality: offer.modality,
        fixedRatePercent: offer.fixedRatePercent,
        euriborPercent: offer.euriborPercent,
        variableSpreadPercent: offer.variableSpreadPercent,
        mixedFixedYears: offer.mixedFixedYears,
        durationYears: offer.durationYears,
        openingFeePercent: offer.openingFeePercent,
        annualLinkedProductsCostEur: offer.annualLinkedProductsCostEur,
      });
      kvRow(
        `${offer.bankName} (${offer.modality}, ${offer.durationYears} años)`,
        `${eur(sim.initialMonthlyPayment, 2)}/mes · Total banco: ${eur(sim.totalPaidToBank)}`
      );
    }
  }

  paragraph('Test de estrés ante subidas de tipo de interés:', 8.5, [11, 27, 50]);
  for (const s of stressScenarios) {
    kvRow(
      `${s.label} (${pct(s.appliedRatePercent, 2)})`,
      `${eur(s.monthlyPayment, 2)}/mes (${s.deltaMonthlyEur > 0 ? `+${eur(s.deltaMonthlyEur, 0)}` : 'base'}) · DTI ${pct(s.stressedDtiPercent, 1)}`
    );
  }

  if (earlyRepay.lumpSum > 0) {
    paragraph(
      `Simulación de amortización anticipada de ${eur(earlyRepay.lumpSum)} en el año ${earlyRepay.atYear}: Reducir cuota ahorra ${eur(earlyRepay.reducePayment.interestSaved)} en intereses (nueva cuota ${eur(earlyRepay.reducePayment.newMonthlyPayment, 2)}/mes). Reducir plazo ahorra ${eur(earlyRepay.reduceTerm.interestSaved)} en intereses y elimina ${earlyRepay.reduceTerm.monthsEliminated} meses (${earlyRepay.reduceTerm.yearsEliminated.toFixed(1)} años).`
    );
  }

  // 6. Criterios de viabilidad
  section('06', 'Análisis detallado de viabilidad financiera');
  for (const c of viability.criteria) {
    const tag = c.status === 'ok' ? '[OK]' : c.status === 'warning' ? '[AJUSTADO]' : '[RIESGO]';
    kvRow(`${tag} ${c.label}`, c.metric, true);
    paragraph(c.explanation, 8);
  }

  // 7. Riesgos detectados
  section('07', 'Riesgos detectados y mitigación');
  if (viability.risks.length === 0) {
    paragraph('No se han detectado alertas críticas automáticas con los parámetros actuales. Mantén la verificación documental antes de comprometer señal o arras.');
  } else {
    for (const r of viability.risks) {
      paragraph(`• ${r}`, 8.3);
    }
  }

  // 8. Comparativa de viviendas guardadas
  section('08', 'Comparativa de viviendas guardadas');
  if (workspace.savedProperties.length === 0) {
    paragraph('Todavía no has guardado viviendas adicionales en el comparador del Homebuyer Kit.');
  } else {
    for (const prop of workspace.savedProperties.slice(0, 8)) {
      const pRes = analyzePropertyPurchase(prop, workspace.buyer);
      kvRow(
        `${prop.name} (${prop.areaSqm} m2 · ${eur(pRes.pricePerSqm)}/m2)`,
        `Precio ${eur(prop.price)} · Cuota ${eur(pRes.initialMonthlyMortgagePayment, 0)}/mes · Liquidez rest. ${eur(pRes.remainingLiquidityAfterPurchase)}`
      );
    }
  }

  // 9. Progreso del checklist de 9 etapas
  section('09', 'Estado del proceso guiado de compra (9 etapas)');
  const doneTotal = workspace.completedTaskIds.length;
  kvRow(
    'Progreso global del checklist',
    `${doneTotal} / ${TOTAL_9_STAGE_TASKS} tareas completadas (${Math.round((doneTotal / Math.max(1, TOTAL_9_STAGE_TASKS)) * 100)} %)`,
    true
  );
  for (const stage of HOMEBUYER_9_STAGES) {
    const stageDone = stage.tasks.filter((t) =>
      workspace.completedTaskIds.includes(t.id)
    ).length;
    kvRow(
      `Etapa ${stage.number}: ${stage.title}`,
      `${stageDone}/${stage.tasks.length} tareas`
    );
    const note = workspace.stageNotes[stage.id]?.trim();
    if (note) {
      paragraph(`  Nota personal: ${note}`, 7.8);
    }
  }

  // 10. Conclusiones y aviso legal
  section('10', 'Conclusiones y aviso legal');
  paragraph(
    'Este informe consolida exclusivamente los datos introducidos en tu espacio privado de Homebuyer Kit y los cálculos deterministas realizados por FinanTool. Antes de firmar arras, oferta vinculante (FEIN) o escritura pública, contrasta los importes definitivos con tu entidad bancaria, la administración tributaria de tu comunidad autónoma y tu notario o asesor legal independiente.',
    8
  );

  const dateSlug = new Date().toISOString().slice(0, 10);
  doc.save(`FinanTool-Informe-Final-Compra-${dateSlug}.pdf`);
}
