import { jsPDF } from 'jspdf';
import { formatNumberES } from './finance';
import type { ReadinessScoreResult } from './readinessScoreEngine';
import type { StressTestReport } from './stressTestEngine';

function pdfEUR(value: number, decimals = 0): string {
  return `${formatNumberES(value, decimals)} EUR`;
}

export function downloadReadinessAndStressPdf(params: {
  readiness: ReadinessScoreResult;
  stress: StressTestReport;
  propertyPrice: number;
  monthlyIncome: number;
  availableSavings: number;
}): void {
  const { readiness, stress, propertyPrice, monthlyIncome, availableSavings } =
    params;

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  // Header
  doc.setFillColor(10, 22, 40);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('FinanTool · Informe de Preparación y Estrés', margin, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const dateStr = new Date().toLocaleDateString('es-ES');
  doc.setTextColor(203, 213, 225);
  doc.text(`Generado el ${dateStr} · Simulación orientativa en EUR`, margin, 22);

  y = 40;
  doc.setTextColor(10, 22, 40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('1. Índice de Preparación Financiera', margin, y);
  y += 7;

  const summaryMetaLines = doc.splitTextToSize(
    `Vivienda: ${pdfEUR(propertyPrice)} | Ingresos: ${pdfEUR(monthlyIncome)}/mes | Ahorro: ${pdfEUR(availableSavings)}`,
    contentWidth - 44
  ) as string[];
  const bannerHeight = Math.max(19, 10 + summaryMetaLines.length * 4.2);

  doc.setFillColor(238, 248, 244);
  doc.rect(margin, y - 4, contentWidth, bannerHeight, 'F');
  doc.setFontSize(18);
  doc.setTextColor(10, 123, 89);
  doc.text(`${readiness.score} / 100`, margin + 4, y + 7);
  doc.setFontSize(10);
  doc.setTextColor(10, 22, 40);
  doc.text(readiness.bandLabel, margin + 42, y + 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 84, 103);
  doc.text(summaryMetaLines, margin + 42, y + 8.5);
  y += bannerHeight + 4;

  doc.setFontSize(9);
  const diagLines = doc.splitTextToSize(readiness.diagnosis, contentWidth) as string[];
  doc.text(diagLines, margin, y);
  y += diagLines.length * 4.5 + 4;

  // Pillars
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(10, 22, 40);
  doc.text('Desglose por pilares', margin, y);
  y += 6;

  doc.setFontSize(8.5);
  for (const pillar of readiness.pillars) {
    if (y > pageHeight - 30) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(10, 22, 40);
    doc.text(`${pillar.label}: ${pillar.score}/${pillar.maxScore} pts (${pillar.metricValue})`, margin, y);
    y += 4;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 84, 103);
    const lines = doc.splitTextToSize(pillar.explanation, contentWidth - 2) as string[];
    doc.text(lines, margin + 2, y);
    y += lines.length * 3.8 + 2.5;
  }

  y += 4;
  if (y > 205) {
    doc.addPage();
    y = 18;
  }

  // Stress Test
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(10, 22, 40);
  doc.text('2. Test de Estrés Financiero', margin, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 84, 103);
  const stressMetaLines = doc.splitTextToSize(
    `Resiliencia: ${stress.resilienceLevel.toUpperCase()} | Margen máx. subida tipos: +${stress.maxSurvivableRateIncreasePercent.toFixed(2)}% | Colchón post-compra: ${pdfEUR(stress.remainingSavingsAfterPurchase)}`,
    contentWidth
  ) as string[];
  doc.text(stressMetaLines, margin, y);
  y += stressMetaLines.length * 4.2 + 3;

  // Table Header
  doc.setFillColor(244, 246, 248);
  doc.rect(margin, y - 3.5, contentWidth, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(10, 22, 40);
  doc.text('Escenario', margin + 2, y + 0.5);
  doc.text('Tipo', margin + 62, y + 0.5);
  doc.text('Cuota', margin + 84, y + 0.5);
  doc.text('Balance mes', margin + 118, y + 0.5);
  doc.text('Autonomía', margin + 152, y + 0.5);
  y += 6.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  for (const s of stress.scenarios) {
    if (y > 268) {
      doc.addPage();
      y = 18;
    }
    doc.setTextColor(10, 22, 40);
    doc.text(s.label.slice(0, 34), margin + 2, y);
    doc.text(`${s.effectiveAnnualRate.toFixed(2)}%`, margin + 62, y);
    doc.text(pdfEUR(s.monthlyMortgagePayment, 0), margin + 84, y);
    if (s.monthlyBalance < 0) {
      doc.setTextColor(180, 35, 24);
    } else {
      doc.setTextColor(10, 123, 89);
    }
    doc.text(pdfEUR(s.monthlyBalance, 0), margin + 118, y);
    doc.setTextColor(71, 84, 103);
    doc.text(
      s.runwayMonths === null ? 'Sostenible' : `${s.runwayMonths} meses`,
      margin + 152,
      y
    );
    y += 5.5;
  }

  y += 6;
  if (y > 265) {
    doc.addPage();
    y = 18;
  }
  doc.setFontSize(7.5);
  doc.setTextColor(102, 112, 133);
  const discLines = doc.splitTextToSize(readiness.disclaimer, contentWidth) as string[];
  doc.text(discLines, margin, y);

  doc.save(`finantool-analisis-preparacion-${new Date().toISOString().slice(0, 10)}.pdf`);
}
