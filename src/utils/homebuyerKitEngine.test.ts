import assert from 'node:assert/strict';
import {
  HOMEBUYER_9_STAGES,
  TOTAL_9_STAGE_TASKS,
  analyzePropertyPurchase,
  createInitialHomebuyerWorkspace,
  evaluatePurchaseViability,
  simulateAdvancedMortgage,
  simulateEarlyRepayment,
  simulateRateStressTest,
} from './homebuyerKitEngine.ts';

function run() {
  const ws = createInitialHomebuyerWorkspace();

  // 1. Complete property analysis
  const analysis = analyzePropertyPurchase(ws.activeProperty, ws.buyer);
  assert.equal(analysis.loanAmount, 208000);
  assert.equal(analysis.downPayment, 52000);
  assert.equal(analysis.ltvPercent, 80);
  assert.ok(analysis.pricePerSqm > 3000 && analysis.pricePerSqm < 3100);
  assert.ok(analysis.initialMonthlyMortgagePayment > 850 && analysis.initialMonthlyMortgagePayment < 910);
  assert.ok(analysis.totalCashNeeded > 65000);
  assert.equal(analysis.closingCosts.isVerifiedOfficialRate, false);

  // 2. Fixed, Variable and Mixed mortgages
  const fixed = simulateAdvancedMortgage({
    loanAmount: 200000,
    modality: 'fixed',
    fixedRatePercent: 3.0,
    euriborPercent: 2.5,
    variableSpreadPercent: 0.6,
    mixedFixedYears: 5,
    durationYears: 30,
  });
  const variable = simulateAdvancedMortgage({
    loanAmount: 200000,
    modality: 'variable',
    fixedRatePercent: 3.0,
    euriborPercent: 2.8,
    variableSpreadPercent: 0.7,
    mixedFixedYears: 5,
    durationYears: 30,
  });
  const mixed = simulateAdvancedMortgage({
    loanAmount: 200000,
    modality: 'mixed',
    fixedRatePercent: 2.2,
    euriborPercent: 2.8,
    variableSpreadPercent: 0.7,
    mixedFixedYears: 5,
    durationYears: 30,
  });
  assert.ok(variable.initialMonthlyPayment > fixed.initialMonthlyPayment);
  assert.ok(mixed.initialMonthlyPayment < fixed.initialMonthlyPayment);
  assert.ok(mixed.subsequentMonthlyPayment > mixed.initialMonthlyPayment);
  assert.ok(fixed.remainingBalanceAtYear10 < fixed.remainingBalanceAtYear5);

  // 3. Early repayment: reduce term MUST save more interest than reduce payment
  const early = simulateEarlyRepayment({
    loanAmount: 200000,
    annualRatePercent: 3.2,
    durationYears: 30,
    lumpSum: 20000,
    atYear: 5,
  });
  assert.ok(early.reducePayment.monthlySavings > 60);
  assert.ok(early.reduceTerm.monthsEliminated > 24);
  assert.ok(early.reduceTerm.interestSaved > early.reducePayment.interestSaved);

  // 4. Rate stress tests (+0%, +1%, +2%, +3%)
  const stress = simulateRateStressTest({
    loanAmount: 200000,
    baseAnnualRatePercent: 3.0,
    durationYears: 30,
    monthlyNetIncome: 3200,
    otherMonthlyDebts: 150,
  });
  assert.equal(stress.length, 4);
  assert.equal(stress[0].deltaMonthlyEur, 0);
  assert.ok(stress[3].monthlyPayment > stress[0].monthlyPayment + 300);
  assert.ok(stress[3].stressedDtiPercent > stress[0].stressedDtiPercent);

  // 5. Purchase viability analyzer (cash shortfall triggers high_risk)
  const poorBuyer = {
    ...ws.buyer,
    availableSavings: 25000,
    monthlyNetHouseholdIncome: 2200,
  };
  const tightAnalysis = analyzePropertyPurchase(ws.activeProperty, poorBuyer);
  const viability = evaluatePurchaseViability(tightAnalysis, poorBuyer);
  assert.equal(viability.verdict, 'high_risk');
  assert.ok(viability.recommendedMaxPropertyPrice < ws.activeProperty.price);
  assert.ok(viability.risks.length >= 1);

  // 6. All 9 buying stages exist with tasks, docs and warnings
  assert.equal(HOMEBUYER_9_STAGES.length, 9);
  assert.equal(TOTAL_9_STAGE_TASKS, 27);
  for (const stage of HOMEBUYER_9_STAGES) {
    assert.ok(stage.documents.length >= 2);
    assert.ok(stage.warnings.length >= 2);
    assert.ok(stage.tasks.length >= 3);
  }

  console.log('HOMEBUYER_KIT_ENGINE_TESTS_PASSED');
}

run();
