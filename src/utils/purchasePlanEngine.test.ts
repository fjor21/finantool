import assert from 'node:assert/strict';
import { AUTONOMOUS_COMMUNITIES, getDefaultTargetDate } from './finance.ts';
import {
  DEFAULT_ASSUMED_FINANCING_PERCENT,
  calculatePurchasePlan,
  comparePurchasePlans,
  computeFrenchMonthlyPayment,
  createDefaultPurchasePlanInputs,
  projectSavingsBalance,
  validatePurchasePlanInputs,
} from './purchasePlanEngine.ts';
import {
  REGIONAL_TAX_CONFIG,
  estimateClosingCosts,
  getRegionalTaxProfile,
} from './regionalTaxes.ts';

function run() {
  // 1. Cobertura de las 19 comunidades y honestidad fiscal (ninguna tarifa marcada como oficial verificada)
  assert.equal(Object.keys(REGIONAL_TAX_CONFIG).length, 19);
  for (const community of AUTONOMOUS_COMMUNITIES) {
    const profile = getRegionalTaxProfile(community);
    assert.equal(profile.hasVerifiedOfficialRate, false);
    assert.ok(profile.verificationNote.length > 20);
  }

  // 2. Separación estricta de costes (impuestos, notaría, registro, gestoría, tasación, otros)
  const secondHandCosts = estimateClosingCosts(
    250000,
    'Madrid (Comunidad de)',
    'second-hand',
    {
      itpRatePercent: 6,
      notaryFee: 1000,
      registryFee: 600,
      agencyFee: 450,
      appraisalFee: 350,
      otherFees: 100,
    }
  );
  assert.equal(secondHandCosts.isVerifiedOfficialRate, false);
  assert.equal(secondHandCosts.primaryTaxAmount, 15000);
  assert.equal(secondHandCosts.secondaryTaxAmount, 0);
  assert.equal(secondHandCosts.totalTaxes, 15000);
  assert.equal(secondHandCosts.totalAdminFees, 2500);
  assert.equal(secondHandCosts.totalClosingCosts, 17500);

  const newBuildCosts = estimateClosingCosts(200000, 'Cataluña', 'new', {
    ivaRatePercent: 10,
    ajdRatePercent: 1.5,
    notaryFee: 950,
    registryFee: 600,
    agencyFee: 450,
    appraisalFee: 400,
    otherFees: 150,
  });
  assert.equal(newBuildCosts.primaryTaxAmount, 20000);
  assert.equal(newBuildCosts.secondaryTaxAmount, 3000);
  assert.equal(newBuildCosts.totalTaxes, 23000);
  assert.equal(newBuildCosts.totalAdminFees, 2550);
  assert.equal(newBuildCosts.totalClosingCosts, 25550);

  // 3. Sistema francés de amortización (incluyendo caso TIN = 0 %)
  const zeroRatePayment = computeFrenchMonthlyPayment(120000, 0, 10);
  assert.equal(Math.round(zeroRatePayment), 1000);

  const standardPayment = computeFrenchMonthlyPayment(180000, 3.0, 30);
  // M = 180000 * [0.0025 * 1.0025^360] / [1.0025^360 - 1] ≈ 758.89 EUR
  assert.ok(Math.abs(standardPayment - 758.89) < 0.2);

  // 4. Proyección de ahorro a 12, 24 y 36 meses
  assert.equal(projectSavingsBalance(10000, 500, 0, 12), 16000);
  assert.equal(projectSavingsBalance(10000, 500, 0, 24), 22000);
  assert.equal(projectSavingsBalance(10000, 500, 0, 36), 28000);

  // 5. Cálculo integral del plan y porcentaje por defecto 80 % cuando desiredFinancingPercent === null
  const plan = createDefaultPurchasePlanInputs({
    monthlyNetHouseholdIncome: 3200,
    currentSavings: 20000,
    monthlyHabitualExpenses: 1700,
    plannedMonthlySavings: 1000,
    buyersCount: 2,
    community: 'Andalucía',
    targetPropertyPrice: 200000,
    propertyType: 'second-hand',
    targetPurchaseDate: getDefaultTargetDate(36),
    desiredFinancingPercent: null,
    annualInterestRate: 3.0,
    durationYears: 30,
    annualSavingsYieldPercent: 0,
    itpRatePercent: 7,
    notaryFee: 900,
    registryFee: 500,
    agencyFee: 400,
    appraisalFee: 350,
    otherFees: 150,
  });

  const calc = calculatePurchasePlan(plan);
  assert.equal(calc.isValid, true);
  assert.equal(calc.isDefaultFinancingAssumed, true);
  assert.equal(calc.effectiveFinancingPercent, DEFAULT_ASSUMED_FINANCING_PERCENT);
  assert.equal(calc.estimatedDownPayment, 40000); // 20% de 200.000
  assert.equal(calc.closingCosts.totalTaxes, 14000); // 7% ITP de 200.000
  assert.equal(calc.closingCosts.totalAdminFees, 2300);
  assert.equal(calc.totalCashNeeded, 56300);
  assert.equal(calc.capitalShortfall, 36300); // 56.300 - 20.000
  assert.equal(calc.monthsToGoal, 37); // 20.000 + 37 * 1.000 = 57.000 >= 56.300
  assert.equal(calc.savingsAt12Months, 32000);
  assert.equal(calc.savingsAt24Months, 44000);
  assert.equal(calc.savingsAt36Months, 56000);
  assert.equal(calc.projectionSeries.length, 37); // meses 0..36
  assert.ok(calc.stressMonthlyMortgagePayment > calc.estimatedMonthlyMortgagePayment);

  // Esfuerzo hipotecario saludable (< 30 % sobre 3.200 €)
  assert.ok(calc.incomeEffortPercent !== null && calc.incomeEffortPercent < 25);
  assert.equal(calc.effortLevel, 'healthy');

  // 6. Tareas personalizadas: 3 gratuitas + resto premium
  const freeTasks = calc.tasks.filter((t) => t.tier === 'free');
  const premiumTasks = calc.tasks.filter((t) => t.tier === 'premium');
  assert.equal(freeTasks.length, 3);
  assert.ok(premiumTasks.length >= 4);

  // 7. Validaciones estrictas de formulario en euros
  const invalidPlan = createDefaultPurchasePlanInputs({
    name: 'A',
    monthlyNetHouseholdIncome: 0,
    currentSavings: -500,
    targetPropertyPrice: 2000,
    targetPurchaseDate: '2020-01',
    desiredFinancingPercent: 120,
    durationYears: 0,
  });
  const validation = validatePurchasePlanInputs(invalidPlan);
  assert.equal(validation.isValid, false);
  assert.ok(validation.fieldErrors.name);
  assert.ok(validation.fieldErrors.monthlyNetHouseholdIncome);
  assert.ok(validation.fieldErrors.currentSavings);
  assert.ok(validation.fieldErrors.targetPropertyPrice);
  assert.ok(validation.fieldErrors.targetPurchaseDate);
  assert.ok(validation.fieldErrors.desiredFinancingPercent);
  assert.ok(validation.fieldErrors.durationYears);

  // 8. Comparación de múltiples planes (funcionalidad Premium)
  const higherPlan = createDefaultPurchasePlanInputs({
    id: 'plan_2',
    name: 'Vivienda B más amplia',
    targetPropertyPrice: 300000,
    currentSavings: 20000,
    plannedMonthlySavings: 1000,
    monthlyNetHouseholdIncome: 3200,
  });
  const rows = comparePurchasePlans([plan, higherPlan]);
  assert.equal(rows.length, 2);
  assert.ok(rows[1].totalCashNeeded > rows[0].totalCashNeeded);
  assert.ok(rows[1].estimatedMonthlyMortgagePayment > rows[0].estimatedMonthlyMortgagePayment);

  // 9. Escenarios de financiación al 80 %, 90 % y 100 % (incluyendo liquidez total 0 €)
  for (const finPct of [80, 90, 100]) {
    const finPlan = createDefaultPurchasePlanInputs({
      targetPropertyPrice: 200000,
      desiredFinancingPercent: finPct,
      currentSavings: 10000,
      plannedMonthlySavings: 1000,
      itpRatePercent: 8,
      notaryFee: 950,
      registryFee: 600,
      agencyFee: 450,
      appraisalFee: 400,
      otherFees: 150,
    });
    const finCalc = calculatePurchasePlan(finPlan);
    assert.equal(finCalc.effectiveFinancingPercent, finPct);
    assert.equal(finCalc.loanAmount, (200000 * finPct) / 100);
    assert.equal(finCalc.estimatedDownPayment, 200000 - finCalc.loanAmount);
    assert.equal(
      finCalc.totalCashNeeded,
      finCalc.estimatedDownPayment + finCalc.closingCosts.totalClosingCosts
    );
  }

  const zeroCashPlan = createDefaultPurchasePlanInputs({
    targetPropertyPrice: 200000,
    desiredFinancingPercent: 100,
    currentSavings: 0,
    plannedMonthlySavings: 0,
    itpRatePercent: 0,
    notaryFee: 0,
    registryFee: 0,
    agencyFee: 0,
    appraisalFee: 0,
    otherFees: 0,
  });
  const zeroCashCalc = calculatePurchasePlan(zeroCashPlan);
  assert.equal(zeroCashCalc.totalCashNeeded, 0);
  assert.equal(zeroCashCalc.isGoalReachedNow, true);
  assert.equal(zeroCashCalc.monthsToGoal, 0);
  assert.equal(zeroCashCalc.estimatedCompletionLabel, 'Liquidez ya alcanzada');

  // 10. Ahorro mensual 0 €, ahorro negativo rechazado y distinción > 50 años
  const zeroSavingsPlan = createDefaultPurchasePlanInputs({
    currentSavings: 5000,
    plannedMonthlySavings: 0,
    annualSavingsYieldPercent: 0,
    targetPropertyPrice: 250000,
  });
  const zeroSavingsCalc = calculatePurchasePlan(zeroSavingsPlan);
  assert.equal(zeroSavingsCalc.isReachable, false);
  assert.equal(zeroSavingsCalc.monthsToGoal, null);
  assert.equal(
    zeroSavingsCalc.estimatedCompletionLabel,
    'No alcanzable con ahorro mensual 0 €'
  );

  const slowSavingsPlan = createDefaultPurchasePlanInputs({
    currentSavings: 0,
    plannedMonthlySavings: 100,
    annualSavingsYieldPercent: 0,
    targetPropertyPrice: 10000000,
  });
  const slowSavingsCalc = calculatePurchasePlan(slowSavingsPlan);
  assert.equal(slowSavingsCalc.isReachable, false);
  assert.equal(
    slowSavingsCalc.estimatedCompletionLabel,
    'Más de 50 años con el ahorro actual'
  );

  const negativeSavingsValidation = validatePurchasePlanInputs(
    createDefaultPurchasePlanInputs({
      plannedMonthlySavings: -150,
      monthlyHabitualExpenses: -50,
      annualSavingsYieldPercent: -1,
    })
  );
  assert.equal(negativeSavingsValidation.isValid, false);
  assert.ok(negativeSavingsValidation.fieldErrors.plannedMonthlySavings);
  assert.ok(negativeSavingsValidation.fieldErrors.monthlyHabitualExpenses);
  assert.ok(negativeSavingsValidation.fieldErrors.annualSavingsYieldPercent);

  // 11. Valores extremos y fecha objetivo extrema (sin NaN ni Infinity)
  const extremePlan = createDefaultPurchasePlanInputs({
    targetPropertyPrice: 10000000,
    currentSavings: 0,
    plannedMonthlySavings: 500,
    annualSavingsYieldPercent: 25,
    annualInterestRate: 25,
    durationYears: 1,
    targetPurchaseDate: '9999-12',
    desiredFinancingPercent: 40,
  });
  const extremeValidation = validatePurchasePlanInputs(extremePlan);
  assert.equal(extremeValidation.isValid, false);
  assert.ok(extremeValidation.fieldErrors.targetPurchaseDate);

  const extremeCalc = calculatePurchasePlan(extremePlan);
  assert.ok(Number.isFinite(extremeCalc.requiredMonthlySavingsForTargetDate));
  assert.ok(Number.isFinite(extremeCalc.monthlyDeltaForTargetDate));
  assert.ok(Number.isFinite(extremeCalc.estimatedMonthlyMortgagePayment));
  assert.ok(Number.isFinite(extremeCalc.totalInterestPaid));
  const higherDownVar = extremeCalc.mortgageVariants.find(
    (v) => v.id === 'var-higher-down'
  );
  assert.ok(higherDownVar);
  assert.equal(higherDownVar.financingPercent, 30);

  console.log('PURCHASE_PLAN_ENGINE_TESTS_PASSED');
}

run();
