import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFinancialControlCenter } from './controlCenterEngine.ts';
import { getDefaultState } from '../hooks/useFinanToolState.ts';
import { createDefaultPurchasePlanInputs } from './purchasePlanEngine.ts';
import { createEmptyPersonalFinanceWorkspace } from './personalFinanceEngine.ts';
import { createInitialHomebuyerWorkspace } from './homebuyerKitEngine.ts';

test('unedited guest state never invents balances, income, net worth or goals', () => {
  const defaultPlan = createDefaultPurchasePlanInputs({ id: 'primary' });
  const emptyPf = createEmptyPersonalFinanceWorkspace();
  const defaultKit = createInitialHomebuyerWorkspace();

  const model = buildFinancialControlCenter({
    finanToolState: { ...getDefaultState(), hasUserEditedData: false },
    purchasePlan: defaultPlan,
    purchasePlanSnapshots: [],
    personalFinance: emptyPf,
    hasPremiumAccess: false,
    homebuyerWorkspace: defaultKit,
    hasKitAccess: false,
    isAuthenticated: false,
    emailVerified: false,
    userUid: null,
  });

  assert.equal(model.sources.hasAnyUserData, false);
  assert.equal(model.sources.activeSources.length, 0);
  assert.equal(model.netWorth.available, false);
  assert.equal(model.netWorth.valueEur, null);
  assert.equal(model.accumulatedSavings.available, false);
  assert.equal(model.accumulatedSavings.totalSavingsEur, null);
  assert.equal(model.homeSavingsGoal.available, false);
  assert.equal(model.homeSavingsGoal.targetAmountEur, null);
  assert.equal(model.goalProgress.available, false);
  assert.equal(model.mortgageCapacity.available, false);
  assert.equal(model.estimatedMonthlyPayment.available, false);
  assert.equal(model.plannedPurchaseCosts.available, false);
  assert.equal(model.savingsEvolution.mode, 'empty');
  assert.ok(model.sources.missingProfileAreas.length >= 3);
  assert.ok(model.milestones.some((m) => m.status === 'setup'));
  assert.ok(model.recommendations.length >= 1);
});

test('free verified user with edited Purchase Plan gets housing goal, progress, costs and capacity without invented net worth', () => {
  const plan = createDefaultPurchasePlanInputs({
    id: 'primary',
    monthlyNetHouseholdIncome: 3400,
    currentSavings: 36000,
    monthlyHabitualExpenses: 1900,
    plannedMonthlySavings: 1100,
    community: 'Madrid (Comunidad de)',
    targetPropertyPrice: 250000,
    propertyType: 'second-hand',
    desiredFinancingPercent: 80,
    annualInterestRate: 3.0,
    durationYears: 30,
    wizardCompleted: true,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-02-01T10:00:00.000Z',
  });

  const model = buildFinancialControlCenter({
    finanToolState: { ...getDefaultState(), hasUserEditedData: false },
    purchasePlan: plan,
    purchasePlanSnapshots: [
      {
        id: 'snap_1',
        recordedAt: '2026-01-15T10:00:00.000Z',
        monthLabel: '2026-01',
        amountEur: 34800,
        note: 'Inicio',
      },
      {
        id: 'snap_2',
        recordedAt: '2026-02-15T10:00:00.000Z',
        monthLabel: '2026-02',
        amountEur: 36000,
        note: 'Febrero',
      },
    ],
    personalFinance: null,
    hasPremiumAccess: false,
    homebuyerWorkspace: null,
    hasKitAccess: false,
    isAuthenticated: true,
    emailVerified: true,
    userUid: 'user_free_123',
  });

  assert.equal(model.sources.hasPurchasePlanData, true);
  assert.equal(model.sources.hasAnyUserData, true);
  // Net worth must NOT be invented for a user without Personal Finance balance sheet
  assert.equal(model.netWorth.available, false);
  assert.equal(model.netWorth.valueEur, null);

  // Accumulated savings from Purchase Plan
  assert.equal(model.accumulatedSavings.available, true);
  assert.equal(model.accumulatedSavings.totalSavingsEur, 36000);
  assert.equal(model.accumulatedSavings.kind, 'user_input');
  assert.equal(model.accumulatedSavings.sourceLabel, 'Mi Plan de Compra');

  // Goal & closing costs
  assert.equal(model.homeSavingsGoal.available, true);
  assert.equal(model.homeSavingsGoal.downPaymentEur, 50000);
  assert.ok((model.plannedPurchaseCosts.totalCostsEur ?? 0) > 15000);
  assert.equal(model.plannedPurchaseCosts.kind, 'estimate');

  // Progress %
  assert.equal(model.goalProgress.available, true);
  assert.ok((model.goalProgress.percentAchieved ?? 0) > 40 && (model.goalProgress.percentAchieved ?? 0) < 70);
  assert.ok((model.goalProgress.remainingEur ?? 0) > 25000);

  // Mortgage capacity & payment
  assert.equal(model.mortgageCapacity.available, true);
  assert.equal(model.mortgageCapacity.maxAffordableMonthlyPaymentEur, 1190);
  assert.equal(model.estimatedMonthlyPayment.available, true);
  assert.ok((model.estimatedMonthlyPayment.monthlyPaymentEur ?? 0) > 800);
  assert.equal(model.estimatedMonthlyPayment.effortStatus, 'healthy');

  // Both history snapshots AND projection series
  assert.equal(model.savingsEvolution.mode, 'both');
  assert.equal(model.savingsEvolution.historyPoints.length, 2);
  assert.equal(model.savingsEvolution.projectionPoints.length, 37);
});

test('premium user with Personal Finance balance sheet computes exact net worth, debt impact and snapshots', () => {
  const pf = createEmptyPersonalFinanceWorkspace();
  pf.profile.monthlyNetIncome = 4200;
  pf.profile.monthlyFixedExpenses = 1400;
  pf.profile.monthlyVariableExpenses = 700;
  pf.profile.liquidCash = 42000;
  pf.profile.investments = 28000;
  pf.profile.realEstateAssets = 0;
  pf.profile.otherAssets = 5000;
  pf.profile.debts = [
    {
      id: 'd1',
      name: 'Préstamo coche',
      balance: 9000,
      monthlyPayment: 320,
      annualInterestRate: 7.5,
    },
  ];
  pf.snapshots = [
    {
      month: '2026-01',
      netWorth: 62000,
      liquidCash: 39000,
      investments: 27000,
      totalDebt: 9500,
      savingsRatePercent: 40,
    },
  ];

  const plan = createDefaultPurchasePlanInputs({
    id: 'primary',
    monthlyNetHouseholdIncome: 4200,
    currentSavings: 42000,
    monthlyHabitualExpenses: 2420,
    plannedMonthlySavings: 1500,
    targetPropertyPrice: 280000,
    wizardCompleted: true,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-02-01T10:00:00.000Z',
  });

  const model = buildFinancialControlCenter({
    finanToolState: { ...getDefaultState(), hasUserEditedData: false },
    purchasePlan: plan,
    personalFinance: pf,
    hasPremiumAccess: true,
    homebuyerWorkspace: null,
    hasKitAccess: false,
    isAuthenticated: true,
    emailVerified: true,
    userUid: 'user_premium_1',
  });

  // Net worth = 42000 + 28000 + 5000 - 9000 = 66000
  assert.equal(model.netWorth.available, true);
  assert.equal(model.netWorth.valueEur, 66000);
  assert.equal(model.netWorth.totalAssetsEur, 75000);
  assert.equal(model.netWorth.totalDebtEur, 9000);

  // Total savings = liquidCash + investments = 70000, while housing liquidity uses plan's 42000
  assert.equal(model.accumulatedSavings.totalSavingsEur, 70000);
  assert.equal(model.accumulatedSavings.housingLiquidEur, 42000);
  assert.equal(model.goalProgress.allocatedSavingsEur, 42000);

  // Existing debt reduces max affordable monthly payment: 4200 * 0.35 - 320 = 1150
  assert.equal(model.mortgageCapacity.existingMonthlyDebtEur, 320);
  assert.equal(model.mortgageCapacity.maxAffordableMonthlyPaymentEur, 1150);

  // High-interest debt milestone + recommendation triggered
  assert.ok(model.milestones.some((m) => m.category === 'deuda'));
  assert.ok(model.recommendations.some((r) => r.id === 'rec-expensive-debt'));
});

test('homebuyer kit user without purchase plan or premium derives goal and payment from active property', () => {
  const kit = createInitialHomebuyerWorkspace();
  kit.buyer.monthlyNetHouseholdIncome = 3800;
  kit.buyer.availableSavings = 82000;
  kit.activeProperty.price = 290000;
  kit.activeProperty.community = 'Cataluña';

  const model = buildFinancialControlCenter({
    finanToolState: { ...getDefaultState(), hasUserEditedData: false },
    purchasePlan: createDefaultPurchasePlanInputs({ id: 'primary' }),
    personalFinance: null,
    hasPremiumAccess: false,
    homebuyerWorkspace: kit,
    hasKitAccess: true,
    isAuthenticated: true,
    emailVerified: true,
    userUid: 'user_kit_1',
  });

  assert.equal(model.sources.hasHomebuyerKitData, true);
  assert.equal(model.netWorth.available, false);
  assert.equal(model.accumulatedSavings.totalSavingsEur, 82000);
  assert.equal(model.accumulatedSavings.sourceLabel, 'Homebuyer Kit');
  assert.equal(model.homeSavingsGoal.community, 'Cataluña');
  assert.equal(model.homeSavingsGoal.targetPropertyPriceEur, 290000);
  assert.equal(model.estimatedMonthlyPayment.available, true);
});

test('edited calculator state detects high DTI and module mismatch cleanly', () => {
  const state = {
    ...getDefaultState(),
    hasUserEditedData: true,
    mortgage: {
      ...getDefaultState().mortgage,
      monthlyNetIncome: 2000,
      availableSavings: 30000,
      propertyPrice: 300000,
      financingPercentage: 80,
      annualInterestRate: 3.5,
      durationYears: 30,
      estimatedExpenseRate: 5,
    },
    purchaseCosts: {
      ...getDefaultState().purchaseCosts,
      propertyPrice: 250000,
    },
  };

  const model = buildFinancialControlCenter({
    finanToolState: state,
    hasPremiumAccess: false,
    hasKitAccess: false,
    isAuthenticated: false,
    emailVerified: false,
    userUid: null,
  });

  assert.equal(model.sources.hasCalculatorData, true);
  assert.equal(model.calculatorSync.hasCalculatorMismatch, true);
  assert.ok((model.estimatedMonthlyPayment.dtiPercent ?? 0) > 35);
  assert.equal(model.estimatedMonthlyPayment.effortStatus, 'stretched');
  assert.ok(model.recommendations.some((r) => r.id === 'rec-sync-calculators'));
  assert.ok(model.recommendations.some((r) => r.id === 'rec-dti-alert'));
});

test('locked premium/kit workspaces are ignored when entitlements are false (privacy/isolation)', () => {
  const pf = createEmptyPersonalFinanceWorkspace();
  pf.profile.liquidCash = 95000;
  pf.profile.monthlyNetIncome = 5000;

  const kit = createInitialHomebuyerWorkspace();
  kit.buyer.availableSavings = 120000;

  const model = buildFinancialControlCenter({
    finanToolState: { ...getDefaultState(), hasUserEditedData: false },
    personalFinance: pf,
    hasPremiumAccess: false,
    homebuyerWorkspace: kit,
    hasKitAccess: false,
    isAuthenticated: true,
    emailVerified: false,
    userUid: 'user_unverified',
  });

  assert.equal(model.sources.hasPersonalFinanceData, false);
  assert.equal(model.sources.hasHomebuyerKitData, false);
  assert.equal(model.sources.hasAnyUserData, false);
  assert.equal(model.netWorth.available, false);
  assert.equal(model.accumulatedSavings.available, false);
});
