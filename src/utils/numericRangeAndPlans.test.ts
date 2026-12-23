import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NUMERIC_LIMITS,
  calculateMortgageAffordability,
  calculatePurchaseCosts,
  calculateSavingsSimulation,
  estimateNetMonthlyFromGross,
  formatCompactEUR,
} from './finance.ts';
import { parseSpanishNumericInput } from '../components/FormControls.tsx';
import {
  BILLING_PLANS,
  STRATEGIC_PRICING_TIERS,
} from './billing.ts';
import {
  calculatePurchasePlan,
  createDefaultPurchasePlanInputs,
  validatePurchasePlanInputs,
} from './purchasePlanEngine.ts';
import { calculatePropertyScenario } from './scenarios.ts';

test('Calculators support small, medium, high, and ultra-high property prices without artificial clamps', () => {
  const cases = [
    { label: 'Pequena (120.000 EUR)', price: 120_000, income: 2_000, savings: 40_000 },
    { label: 'Media (650.000 EUR)', price: 650_000, income: 8_000, savings: 200_000 },
    { label: 'Alta (1.500.000 EUR)', price: 1_500_000, income: 25_000, savings: 500_000 },
    { label: 'Muy alta (7.000.000 EUR)', price: 7_000_000, income: 100_000, savings: 2_500_000 },
    { label: 'Patrimonial maxima (100.000.000 EUR)', price: NUMERIC_LIMITS.propertyPriceMax, income: NUMERIC_LIMITS.incomeMax, savings: NUMERIC_LIMITS.savingsMax },
  ];

  for (const c of cases) {
    const mortgage = calculateMortgageAffordability({
      monthlyNetIncome: c.income,
      existingMonthlyDebt: 0,
      availableSavings: c.savings,
      propertyPrice: c.price,
      annualInterestRate: 3.1,
      durationYears: 30,
      financingPercentage: 80,
      maxDtiRatio: 35,
      estimatedExpenseRate: 10,
    });
    assert.equal(mortgage.isValid, true, `${c.label} mortgage should be valid`);
    assert.equal(mortgage.loanAmount, c.price * 0.8, `${c.label} loanAmount should be exact 80%`);
    assert.equal(mortgage.totalCashNeeded, c.price * 0.3, `${c.label} cash needed should be 20% + 10%`);
    assert.ok(Number.isFinite(mortgage.monthlyPayment) && mortgage.monthlyPayment > 0);

    const costs = calculatePurchaseCosts({
      propertyPrice: c.price,
      community: 'Madrid (Comunidad de)',
      propertyType: 'second-hand',
      itpRatePercent: 6,
      ivaRatePercent: 10,
      ajdRatePercent: 0.75,
      notaryFee: 1_200,
      registryFee: 800,
      appraisalFee: 500,
      agencyFee: 500,
      otherFees: 200,
    });
    assert.equal(costs.isValid, true, `${c.label} purchase costs should be valid`);
    assert.equal(costs.primaryTaxAmount, c.price * 0.06);

    const plan = createDefaultPurchasePlanInputs({
      targetPropertyPrice: c.price,
      monthlyNetHouseholdIncome: c.income,
      currentSavings: c.savings,
      plannedMonthlySavings: Math.round(c.income * 0.25),
    });
    const validation = validatePurchasePlanInputs(plan);
    assert.equal(validation.isValid, true, `${c.label} purchase plan should validate cleanly`);
    assert.deepEqual(validation.errors, [], `${c.label} purchase plan should have zero errors`);
    const planResult = calculatePurchasePlan(plan);
    assert.equal(planResult.isValid, true);
    assert.equal(planResult.loanAmount, c.price * 0.8);

    const scenarioCalc = calculatePropertyScenario({
      name: c.label,
      propertyPrice: c.price,
      downPaymentAvailable: c.price * 0.2,
      expenseRatePercent: 10,
      annualInterestRate: 3.1,
      durationYears: 30,
    });
    assert.equal(scenarioCalc.isValid, true);
    assert.equal(scenarioCalc.loanAmount, c.price * 0.8);
  }
});

test('Savings simulation handles multi-million targets and monthly contributions accurately', () => {
  const highSavings = calculateSavingsSimulation({
    currentSavings: 2_500_000,
    monthlySavings: 50_000,
    annualInterestRate: 3,
    targetAmount: 6_500_000,
    targetDate: '2035-01',
  });
  assert.equal(highSavings.isValid, true);
  assert.equal(highSavings.isReachable, true);
  assert.ok(highSavings.monthsToTarget !== null && highSavings.monthsToTarget > 0);
});

test('Spanish numeric parser, compact EUR formatter, and gross-to-net helper behave accurately', () => {
  assert.equal(parseSpanishNumericInput('7.000.000', 'EUR'), 7_000_000);
  assert.equal(parseSpanishNumericInput('650000', 'EUR'), 650_000);
  assert.equal(parseSpanishNumericInput('3,25', '%'), 3.25);
  assert.equal(parseSpanishNumericInput('1.250.500,75', 'EUR'), 1_250_500.75);
  assert.equal(parseSpanishNumericInput('', 'EUR'), null);

  assert.equal(formatCompactEUR(7_000_000), '7 M€');
  assert.equal(formatCompactEUR(1_500_000), '1,5 M€');
  assert.equal(formatCompactEUR(240_000), '240 k€');

  assert.equal(Math.round(estimateNetMonthlyFromGross(10_000, 22)), 7_800);
  assert.equal(Math.round(estimateNetMonthlyFromGross(100_000, 35)), 65_000);
});

test('Commercial pricing tiers are consolidated to 3 clean tiers aligned with Stripe LIVE prices', () => {
  assert.equal(STRATEGIC_PRICING_TIERS.length, 3);
  assert.deepEqual(
    STRATEGIC_PRICING_TIERS.map((t) => t.id),
    ['free', 'premium', 'kit']
  );

  const premium = BILLING_PLANS.find((p) => p.id === 'premium');
  const kit = BILLING_PLANS.find((p) => p.id === 'kit');
  assert.ok(premium && kit);
  assert.equal(premium.priceAmountEur, 7.99);
  assert.equal(kit.priceAmountEur, 29);
});
