import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateReadinessScore,
  compareReadinessSnapshots,
  createReadinessSnapshot,
} from './readinessScoreEngine.ts';
import { runFinancialStressTest } from './stressTestEngine.ts';

test('calculateReadinessScore produces high score for well-capitalized low-DTI buyer', () => {
  const result = calculateReadinessScore({
    monthlyNetIncome: 5000,
    existingMonthlyDebt: 0,
    monthlyFixedExpenses: 1400,
    availableSavings: 110000,
    monthlySavings: 1500,
    propertyPrice: 240000,
    financingPercentage: 80,
    annualInterestRate: 3.0,
    durationYears: 30,
    estimatedExpenseRate: 10,
    incomeStability: 'funcionario',
    hasUserConfirmedStability: true,
  });

  assert.equal(result.isComputable, true);
  assert.ok(result.score >= 80, `Expected >= 80, got ${result.score}`);
  assert.equal(result.band, 'preparado');
  assert.equal(result.cashGap, 0);
  assert.equal(result.pillars.length, 5);
  assert.ok(result.postPurchaseEmergencyMonths >= 6);
  assert.ok(result.disclaimer.includes('No es una puntuación crediticia bancaria'));
});

test('calculateReadinessScore flags low-savings high-DTI buyer accurately', () => {
  const result = calculateReadinessScore({
    monthlyNetIncome: 1800,
    existingMonthlyDebt: 350,
    monthlyFixedExpenses: 900,
    availableSavings: 12000,
    monthlySavings: 100,
    propertyPrice: 260000,
    financingPercentage: 80,
    annualInterestRate: 3.8,
    durationYears: 25,
    estimatedExpenseRate: 10,
    incomeStability: 'temporal_o_variable',
  });

  assert.equal(result.isComputable, true);
  assert.ok(result.score < 42, `Expected < 42, got ${result.score}`);
  assert.equal(result.band, 'riesgo_alto');
  assert.ok(result.cashGap > 0);
  assert.ok(result.weaknesses.length >= 2);
  assert.ok(result.risks.length >= 2);
  assert.ok(result.recommendedActions.length >= 2);
});

test('calculateReadinessScore handles zero income safely without NaN', () => {
  const result = calculateReadinessScore({
    monthlyNetIncome: 0,
    existingMonthlyDebt: 0,
    monthlyFixedExpenses: 500,
    availableSavings: 20000,
    monthlySavings: 0,
    propertyPrice: 200000,
    financingPercentage: 80,
    annualInterestRate: 3.1,
    durationYears: 30,
    estimatedExpenseRate: 10,
    incomeStability: 'indefinido_estable',
  });

  assert.equal(result.isComputable, false);
  assert.equal(result.score, 0);
  assert.equal(Number.isNaN(result.dtiRatioPercent), false);
});

test('compareReadinessSnapshots tracks score and gap deltas accurately', () => {
  const baseInput = {
    monthlyNetIncome: 3200,
    existingMonthlyDebt: 0,
    monthlyFixedExpenses: 1300,
    availableSavings: 45000,
    monthlySavings: 600,
    propertyPrice: 220000,
    financingPercentage: 80,
    annualInterestRate: 3.1,
    durationYears: 30,
    estimatedExpenseRate: 10,
    incomeStability: 'indefinido_estable' as const,
  };

  const before = calculateReadinessScore(baseInput);
  const snapshot = createReadinessSnapshot(before, baseInput, 'Antes');
  const after = calculateReadinessScore({
    ...baseInput,
    availableSavings: 75000,
  });

  const delta = compareReadinessSnapshots(after, snapshot);
  assert.ok(delta.scoreDelta > 0);
  assert.ok(delta.cashGapDelta < 0);
  assert.ok(delta.emergencyMonthsDelta > 0);
});

test('runFinancialStressTest computes rate hikes, job loss runway, and combined adverse scenario', () => {
  const report = runFinancialStressTest({
    monthlyNetIncome: 3400,
    existingMonthlyDebt: 150,
    monthlyLivingExpenses: 1300,
    availableSavings: 88000,
    propertyPrice: 220000,
    financingPercentage: 80,
    annualInterestRate: 3.0,
    durationYears: 30,
    estimatedExpenseRate: 10,
    unexpectedCostEur: 8000,
    temporaryUnemploymentIncomeEur: 0,
  });

  assert.equal(report.isComputable, true);
  assert.equal(report.scenarios.length, 10);

  const base = report.scenarios.find((s) => s.id === 'base');
  const plus2 = report.scenarios.find((s) => s.id === 'rate_plus_2');
  const jobLoss = report.scenarios.find((s) => s.id === 'job_loss');
  const combined = report.scenarios.find((s) => s.id === 'combined_adverse');

  assert.ok(base && plus2 && jobLoss && combined);
  assert.ok(plus2.monthlyMortgagePayment > base.monthlyMortgagePayment);
  assert.equal(jobLoss.monthlyIncome, 0);
  assert.ok(jobLoss.runwayMonths !== null && jobLoss.runwayMonths > 0);
  assert.ok(combined.monthlyBalance < base.monthlyBalance);
});

test('runFinancialStressTest handles zero-rate mortgage and zero remaining buffer safely', () => {
  const report = runFinancialStressTest({
    monthlyNetIncome: 2000,
    existingMonthlyDebt: 0,
    monthlyLivingExpenses: 1200,
    availableSavings: 10000,
    propertyPrice: 200000,
    financingPercentage: 80,
    annualInterestRate: 0,
    durationYears: 20,
    estimatedExpenseRate: 10,
    unexpectedCostEur: 5000,
    temporaryUnemploymentIncomeEur: 0,
  });

  assert.equal(report.isComputable, true);
  assert.equal(report.remainingSavingsAfterPurchase, 0);
  const jobLoss = report.scenarios.find((s) => s.id === 'job_loss');
  assert.equal(jobLoss?.runwayMonths, 0);
  assert.equal(report.resilienceLevel, 'baja');
});
