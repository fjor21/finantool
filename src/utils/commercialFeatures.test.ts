import assert from 'node:assert/strict';
import {
  calculateMortgageAffordability,
  calculatePurchaseCosts,
  calculateSavingsSimulation,
  getDefaultTargetDate,
} from './finance';
import {
  MAX_COMPARED_PROPERTIES,
  SavedScenarioRecord,
  buildScenariosCsv,
  calculatePropertyScenario,
  validatePropertyScenario,
} from './scenarios';
import { canAccessFeature, resolveUserEntitlements } from './entitlements';
import {
  KIT_CHECKLIST_SECTIONS,
  buildDownPaymentSavingsPlan,
  buildHomebuyerKitCsvTemplates,
  buildHomebuyerKitPdfDocument,
  buildHomebuyerKitTxt,
  buildPropertyComparisonTemplateRows,
  buildPurchaseBudgetTemplateRows,
} from './homebuyerKit';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';

function approxEqual(actual: number, expected: number, tolerance = 0.02, label = '') {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: expected ~${expected}, got ${actual}`
  );
}

// 1. Validaciones y cálculos del comparador de viviendas
{
  const standard = calculatePropertyScenario({
    name: 'Piso referencia 230k',
    propertyPrice: 230000,
    downPaymentAvailable: 46000,
    expenseRatePercent: 10,
    annualInterestRate: 3.1,
    durationYears: 30,
  });
  assert.equal(standard.isValid, true);
  assert.equal(standard.loanAmount, 184000);
  approxEqual(standard.financingPercentage, 80, 0.01, 'Financiación %');
  assert.equal(standard.estimatedExpenses, 23000);
  assert.equal(standard.totalInitialCashNeeded, 69000);
  // Cuota francesa exacta para 184.000 € al 3,10 % a 30 años
  const r = 0.031 / 12;
  const expectedMonthly = (184000 * r * Math.pow(1 + r, 360)) / (Math.pow(1 + r, 360) - 1);
  approxEqual(standard.monthlyPayment, expectedMonthly, 0.01, 'Cuota mensual');
  approxEqual(
    standard.totalEstimatedCost,
    69000 + expectedMonthly * 360,
    0.5,
    'Coste total estimado'
  );

  // Tipo de interés 0 %
  const zeroInterest = calculatePropertyScenario({
    name: 'Sin intereses',
    propertyPrice: 120000,
    downPaymentAvailable: 20000,
    expenseRatePercent: 8,
    annualInterestRate: 0,
    durationYears: 10,
  });
  assert.equal(zeroInterest.isValid, true);
  assert.equal(zeroInterest.loanAmount, 100000);
  approxEqual(zeroInterest.monthlyPayment, 100000 / 120, 0.01, 'Cuota 0 %');
  assert.equal(zeroInterest.totalInterestPaid, 0);

  // Pago al contado (entrada == precio)
  const cashBuyer = calculatePropertyScenario({
    name: 'Al contado',
    propertyPrice: 200000,
    downPaymentAvailable: 200000,
    expenseRatePercent: 10,
    annualInterestRate: 3,
    durationYears: 20,
  });
  assert.equal(cashBuyer.isValid, true);
  assert.equal(cashBuyer.loanAmount, 0);
  assert.equal(cashBuyer.monthlyPayment, 0);
  assert.equal(cashBuyer.totalEstimatedCost, 220000);

  // Errores de validación
  const invalidErrors = validatePropertyScenario({
    name: '   ',
    propertyPrice: 150000,
    downPaymentAvailable: 160000,
    expenseRatePercent: 35,
    annualInterestRate: -1,
    durationYears: 50,
  });
  assert.equal(invalidErrors.length, 5, 'Debe detectar los 5 errores de entrada');

  // Plazo decimal rechazado
  const decimalYearErrors = validatePropertyScenario({
    name: 'Plazo decimal',
    propertyPrice: 200000,
    downPaymentAvailable: 40000,
    expenseRatePercent: 10,
    annualInterestRate: 3,
    durationYears: 25.5,
  });
  assert.equal(decimalYearErrors.length, 1, 'Debe exigir plazo entero en años');

  // Matriz completa de 144 escenarios independientes (precios x financiación x tipo x plazo)
  for (const price of [150000, 250000, 400000]) {
    for (const finPct of [80, 90, 100]) {
      const downPayment = Math.round((price * (100 - finPct)) / 100);
      for (const rate of [0, 2, 3, 4]) {
        for (const years of [15, 20, 25, 30]) {
          const calc = calculatePropertyScenario({
            name: `Matriz ${price}-${finPct}-${rate}-${years}`,
            propertyPrice: price,
            downPaymentAvailable: downPayment,
            expenseRatePercent: 10,
            annualInterestRate: rate,
            durationYears: years,
          });
          assert.equal(calc.isValid, true);
          const loan = price - downPayment;
          assert.equal(calc.loanAmount, loan);
          const n = years * 12;
          const r = rate / 100 / 12;
          const expectedMonthly =
            r === 0 ? loan / n : (loan * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
          approxEqual(calc.monthlyPayment, expectedMonthly, 1e-6, 'Matriz cuota francesa');
          const mCalc = calculateMortgageAffordability({
            monthlyNetIncome: 5000,
            existingMonthlyDebt: 0,
            availableSavings: 500000,
            propertyPrice: price,
            annualInterestRate: rate,
            durationYears: years,
            financingPercentage: finPct,
            maxDtiRatio: 35,
            estimatedExpenseRate: 10,
          });
          approxEqual(calc.monthlyPayment, mCalc.monthlyPayment, 1e-6, 'Paridad Hipoteca vs Comparador');
        }
      }
    }
  }
}

// 2. Exportación CSV compatible con Excel (BOM, ';', comillas y coma decimal)
{
  assert.equal(MAX_COMPARED_PROPERTIES, 5);
  const sampleRecords: SavedScenarioRecord[] = [
    {
      id: '1',
      input: {
        name: 'Piso "Centro"; Reformado',
        propertyPrice: 250000,
        downPaymentAvailable: 50000,
        expenseRatePercent: 10,
        annualInterestRate: 3.1,
        durationYears: 30,
      },
      inComparator: true,
      createdAt: '2026-01-10T10:00:00.000Z',
      updatedAt: '2026-01-12T12:30:00.000Z',
    },
  ];
  const csv = buildScenariosCsv(sampleRecords);
  assert.ok(csv.startsWith('\uFEFF'), 'CSV debe incluir BOM UTF-8 para Excel');
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 2, 'Cabecera + 1 fila');
  assert.ok(lines[0].includes(';'), 'Debe usar separador punto y coma');
  assert.ok(
    lines[1].includes('"Piso ""Centro""; Reformado"'),
    'Debe escapar comillas y punto y coma correctamente'
  );
  assert.ok(lines[1].includes('250000,00'), 'Debe usar coma decimal española');
}

// 3. Sistema de permisos (Entitlements estrictos verificados por servidor)
{
  const unauthenticated = resolveUserEntitlements();
  assert.equal(unauthenticated.source, 'unauthenticated');
  assert.equal(unauthenticated.activePlan, 'free');
  assert.equal(unauthenticated.hasPurchasedKit, false);
  assert.equal(canAccessFeature(unauthenticated, 'property_comparator'), false);
  assert.equal(canAccessFeature(unauthenticated, 'csv_export'), false);
  assert.equal(canAccessFeature(unauthenticated, 'scenario_history'), false);
  assert.equal(canAccessFeature(unauthenticated, 'cloud_sync'), false);
  assert.equal(canAccessFeature(unauthenticated, 'homebuyer_kit'), false);

  // Intento de manipulación en cliente sin source='stripe_verified'
  const tamperedClient = resolveUserEntitlements({
    activePlan: 'premium',
    hasPurchasedKit: true,
    source: 'unauthenticated',
  });
  assert.equal(tamperedClient.activePlan, 'free');
  assert.equal(tamperedClient.hasPurchasedKit, false);
  assert.equal(canAccessFeature(tamperedClient, 'property_comparator'), false);
  assert.equal(canAccessFeature(tamperedClient, 'homebuyer_kit'), false);

  const freeVerified = resolveUserEntitlements({
    source: 'stripe_verified',
    activePlan: 'free',
    hasPurchasedKit: false,
  });
  assert.equal(canAccessFeature(freeVerified, 'property_comparator'), false);
  assert.equal(canAccessFeature(freeVerified, 'csv_export'), false);
  assert.equal(canAccessFeature(freeVerified, 'scenario_history'), false);
  assert.equal(canAccessFeature(freeVerified, 'cloud_sync'), false);
  assert.equal(canAccessFeature(freeVerified, 'homebuyer_kit'), false);

  // Kit adquirido NO concede Premium
  const kitVerified = resolveUserEntitlements({
    source: 'stripe_verified',
    activePlan: 'free',
    hasPurchasedKit: true,
  });
  assert.equal(canAccessFeature(kitVerified, 'property_comparator'), false);
  assert.equal(canAccessFeature(kitVerified, 'csv_export'), false);
  assert.equal(canAccessFeature(kitVerified, 'scenario_history'), false);
  assert.equal(canAccessFeature(kitVerified, 'cloud_sync'), false);
  assert.equal(canAccessFeature(kitVerified, 'homebuyer_kit'), true);

  // Premium activo NO incluye el Kit
  const premiumVerified = resolveUserEntitlements({
    source: 'stripe_verified',
    activePlan: 'premium',
    hasPurchasedKit: false,
  });
  assert.equal(canAccessFeature(premiumVerified, 'property_comparator'), true);
  assert.equal(canAccessFeature(premiumVerified, 'csv_export'), true);
  assert.equal(canAccessFeature(premiumVerified, 'scenario_history'), true);
  assert.equal(canAccessFeature(premiumVerified, 'cloud_sync'), true);
  assert.equal(canAccessFeature(premiumVerified, 'homebuyer_kit'), false);

  // Ambos adquiridos
  const bothVerified = resolveUserEntitlements({
    source: 'stripe_verified',
    activePlan: 'premium',
    hasPurchasedKit: true,
  });
  assert.equal(canAccessFeature(bothVerified, 'property_comparator'), true);
  assert.equal(canAccessFeature(bothVerified, 'homebuyer_kit'), true);
}

// 4. Kit de Compra (7 módulos, PDF, CSV y TXT) + Regresión de calculadoras gratuitas
{
  const state: FinanToolPersistedState = {
    mortgage: {
      monthlyNetIncome: 3100,
      existingMonthlyDebt: 150,
      availableSavings: 70000,
      propertyPrice: 230000,
      annualInterestRate: 3.1,
      durationYears: 30,
      financingPercentage: 80,
      maxDtiRatio: 35,
      estimatedExpenseRate: 10,
    },
    purchaseCosts: {
      propertyPrice: 230000,
      community: 'Madrid (Comunidad de)',
      propertyType: 'second-hand',
      itpRatePercent: 6,
      ivaRatePercent: 10,
      ajdRatePercent: 0.75,
      notaryFee: 900,
      registryFee: 550,
      appraisalFee: 400,
      agencyFee: 450,
      otherFees: 200,
    },
    savings: {
      currentSavings: 35000,
      monthlySavings: 950,
      annualInterestRate: 2.0,
      targetAmount: 69000,
      targetDate: getDefaultTargetDate(36),
    },
    onboardingDismissed: false,
    onboardingCompleted: false,
  };

  // Regresión calculadoras gratuitas
  const m = calculateMortgageAffordability(state.mortgage);
  const c = calculatePurchaseCosts(state.purchaseCosts);
  const s = calculateSavingsSimulation(state.savings);
  assert.equal(m.isValid, true);
  assert.equal(c.isValid, true);
  assert.equal(c.totalTaxes, 13800);
  assert.equal(c.totalPurchaseCosts, 16300);
  assert.equal(s.isValid, true);
  assert.ok(s.monthsToTarget !== null && s.monthsToTarget > 0);

  // Kit de Compra
  assert.equal(KIT_CHECKLIST_SECTIONS.length, 4, '4 bloques de checklists interactivos');
  const compared: SavedScenarioRecord[] = [
    {
      id: 'c1',
      input: {
        name: 'Vivienda 1',
        propertyPrice: 230000,
        downPaymentAvailable: 46000,
        expenseRatePercent: 10,
        annualInterestRate: 3.1,
        durationYears: 30,
      },
      inComparator: true,
      createdAt: '2026-01-10T10:00:00.000Z',
      updatedAt: '2026-01-10T10:00:00.000Z',
    },
  ];
  const compTemplate = buildPropertyComparisonTemplateRows(compared);
  assert.equal(compTemplate.length, 5, 'Plantilla siempre lista hasta 5 inmuebles');
  assert.equal(compTemplate[0].isBlank, false);
  assert.equal(compTemplate[1].isBlank, true);

  const budgetRows = buildPurchaseBudgetTemplateRows(state);
  assert.ok(budgetRows.length >= 8);

  const plan = buildDownPaymentSavingsPlan(state);
  assert.equal(plan.milestones.length, 4);
  assert.equal(plan.milestones[0].status, 'Alcanzado'); // 35.000 >= 17.250 (25%)
  assert.equal(plan.milestones[3].status, 'Pendiente'); // 35.000 < 69.000 (100%)

  const kitPdfDoc = buildHomebuyerKitPdfDocument(state, compared);
  const pdfBytes = kitPdfDoc.output('arraybuffer');
  const header = new TextDecoder().decode(new Uint8Array(pdfBytes.slice(0, 5)));
  assert.equal(header, '%PDF-', 'El Kit PDF generado debe comenzar con %PDF-');
  assert.ok(pdfBytes.byteLength > 4000, 'El Kit PDF debe tener contenido sustancial');

  const kitCsv = buildHomebuyerKitCsvTemplates(state, compared);
  assert.ok(kitCsv.startsWith('\uFEFF'));
  assert.ok(kitCsv.includes('PLANTILLA DE COMPARACION DE INMUEBLES'));
  assert.ok(kitCsv.includes('PLANTILLA DE PRESUPUESTO DE COMPRAVENTA'));
  assert.ok(kitCsv.includes('PLAN DE AHORRO PARA LA ENTRADA'));

  const kitTxt = buildHomebuyerKitTxt(state, compared);
  assert.ok(kitTxt.includes('01. CHECKLIST DE PREPARACIÓN FINANCIERA'));
  assert.ok(kitTxt.includes('07. LISTA DE COMPROBACIONES ANTES DE FIRMAR'));

  // Consistencia del Kit cuando Hipoteca, Gastos y Ahorro tienen importes distintos
  const unsyncedState: FinanToolPersistedState = {
    ...state,
    purchaseCosts: {
      ...state.purchaseCosts,
      propertyPrice: 260000,
    },
    savings: {
      ...state.savings,
      currentSavings: 30000,
      targetAmount: 60000,
    },
  };
  const unsyncedBudget = buildPurchaseBudgetTemplateRows(unsyncedState);
  const financingRow = unsyncedBudget.find((r) => r.category === 'Financiación');
  assert.ok(financingRow, 'Debe existir fila de financiación');
  assert.equal(financingRow.estimatedEur, 208000);
  // 208.000 EUR al 3,10 % a 30 años = 888,19 EUR/mes (no 785,71 EUR/mes de 230k)
  assert.ok(financingRow.notes.includes('888,19 EUR/mes'), 'La cuota del presupuesto debe corresponder al precio de gastos');

  const unsyncedPlan = buildDownPaymentSavingsPlan(unsyncedState);
  assert.equal(unsyncedPlan.targetCashNeededEur, 69000);
  // 30.000 + 950/mes al 2 % TAE tarda 39 meses en alcanzar 69.000 EUR (no 30 meses de 60.000 EUR)
  assert.ok(
    unsyncedPlan.monthsToTarget !== null && unsyncedPlan.monthsToTarget >= 38,
    'El plazo del plan de ahorro debe corresponder al objetivo real de 69.000 EUR'
  );
  const expectedSavingsCheck = calculateSavingsSimulation({
    ...unsyncedState.savings,
    targetAmount: 69000,
  });
  approxEqual(
    unsyncedPlan.requiredMonthlyForDateEur,
    expectedSavingsCheck.requiredMonthlySavingsForDate,
    0.01,
    'Cuota mensual objetivo del Kit debe coincidir con el simulador para 69.000 EUR'
  );
}

console.log('ALL FINANTOOL COMMERCIAL FEATURE & REGRESSION TESTS PASSED');
