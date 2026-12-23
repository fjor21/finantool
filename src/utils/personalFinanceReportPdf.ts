import { jsPDF } from 'jspdf';
import {
  calculateDashboardSummary,
  calculateGoalPlan,
  type ExpenseAnalysisResult,
  type PersonalFinanceWorkspace,
} from './personalFinanceEngine';

function eur(n: number): string {
  return `${Math.round(n).toLocaleString('es-ES')} EUR`;
}

export function downloadPersonalFinancePdfReport(
  workspace: PersonalFinanceWorkspace,
  expenseAnalysis: ExpenseAnalysisResult
): void {
  const summary = calculateDashboardSummary(
    workspace.profile,
    workspace.transactions,
    expenseAnalysis.month
  );
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 18;

  const ensureSpace = (needed: number) => {
    if (y + needed > 276) {
      doc.addPage();
      y = 18;
    }
  };

  // Header
  doc.setFillColor(11, 27, 50);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('FinanTool Premium — Informe de Situación Financiera', 14, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Periodo de referencia: ${expenseAnalysis.month} · Generado: ${new Date().toLocaleDateString('es-ES')}`,
    14,
    22
  );

  y = 40;
  doc.setTextColor(11, 27, 50);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('1. Resumen Ejecutivo y Patrimonio Neto', 14, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const kpis: Array<[string, string]> = [
    ['Ingresos netos mensuales', eur(summary.monthlyIncome)],
    ['Gastos totales mensuales (fijos + variables + deudas)', eur(summary.totalMonthlyExpenses)],
    ['Capacidad de ahorro mensual', eur(summary.monthlySavingsCapacity)],
    ['Tasa de ahorro', `${summary.savingsRatePercent.toFixed(1)} %`],
    ['Patrimonio neto estimado', eur(summary.netWorth)],
    ['Efectivo líquido disponible', eur(summary.liquidCash)],
    ['Inversiones declaradas', eur(summary.investments)],
    ['Deuda total declarada', eur(summary.totalDebt)],
    ['Cobertura fondo de emergencia', `${summary.emergencyFundMonths.toFixed(1)} meses`],
    ['Ratio de carga de deuda', `${summary.debtToIncomePercent.toFixed(1)} %`],
  ];

  for (const [label, val] of kpis) {
    ensureSpace(7);
    doc.setTextColor(71, 85, 105);
    doc.text(label, 14, y);
    doc.setTextColor(11, 27, 50);
    doc.setFont('helvetica', 'bold');
    doc.text(val, pageWidth - 14, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    y += 6.2;
  }

  y += 5;
  ensureSpace(22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('2. Indicadores de Salud Financiera (con base explicada)', 14, y);
  y += 7;
  doc.setFontSize(9.5);
  for (const ind of summary.indicators) {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(11, 27, 50);
    doc.text(`${ind.label}: ${ind.valueLabel}`, 14, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const wrapped = doc.splitTextToSize(ind.explanation, pageWidth - 28);
    doc.text(wrapped, 14, y);
    y += wrapped.length * 4.5 + 2.5;
  }

  if (workspace.goals.length > 0) {
    y += 4;
    ensureSpace(20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(11, 27, 50);
    doc.text('3. Seguimiento de Objetivos Financieros', 14, y);
    y += 7;
    doc.setFontSize(9.5);
    for (const g of workspace.goals) {
      ensureSpace(13);
      const analysis = calculateGoalPlan(
        g,
        summary.monthlySavingsCapacity,
        summary.monthlyIncome,
        summary.totalMonthlyExpenses
      );
      doc.setFont('helvetica', 'bold');
      doc.text(`${g.title} (${analysis.progressPercent.toFixed(0)} % completado)`, 14, y);
      y += 4.5;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(
        `Meta: ${eur(g.targetAmount)} · Acumulado: ${eur(g.currentAllocated)} · Ahorro necesario: ${eur(analysis.requiredMonthlySavings)}/mes · Fecha estimada: ${analysis.estimatedCompletionDate || 'Por definir'}`,
        14,
        y
      );
      doc.setTextColor(11, 27, 50);
      y += 6.5;
    }
  }

  if (summary.dataRecommendations.length > 0) {
    y += 4;
    ensureSpace(20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(11, 27, 50);
    doc.text('4. Recomendaciones Basadas en Tus Datos', 14, y);
    y += 7;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    for (const rec of summary.dataRecommendations) {
      ensureSpace(12);
      const lines = doc.splitTextToSize(`• ${rec}`, pageWidth - 28);
      doc.text(lines, 14, y);
      y += lines.length * 4.5 + 2;
    }
  }

  ensureSpace(18);
  y += 6;
  doc.setDrawColor(226, 232, 240);
  doc.line(14, y, pageWidth - 14, y);
  y += 5;
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Documento orientativo generado exclusivamente con los datos introducidos por el usuario en FinanTool. No constituye asesoramiento financiero, fiscal ni de inversión regulado.',
    14,
    y,
    { maxWidth: pageWidth - 28 }
  );

  doc.save(`FinanTool-Informe-Financiero-${expenseAnalysis.month}.pdf`);
}

export function downloadPersonalFinanceTransactionsCsv(
  workspace: PersonalFinanceWorkspace
): void {
  const header = ['Fecha', 'Tipo', 'Categoria', 'Descripcion', 'Importe_EUR', 'Recurrente'];
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = workspace.transactions.map((t) => [
    t.date,
    t.type === 'income' ? 'Ingreso' : 'Gasto',
    t.category,
    escape(t.description),
    (t.type === 'expense' ? -t.amount : t.amount).toFixed(2).replace('.', ','),
    t.recurring ? 'Si' : 'No',
  ]);
  const csv = '\uFEFF' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `FinanTool-Movimientos-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
