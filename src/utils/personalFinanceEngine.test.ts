import assert from 'node:assert/strict';
import {
  analyzeExpenseLedger,
  calculateDashboardSummary,
  calculateFireAndRetirement,
  calculateGoalPlan,
  createEmptyPersonalFinanceWorkspace,
  parseBankTransactionsCsv,
  simulateAmortizeVsInvest,
  simulateBuyVsRent,
  simulateCarCashVsFinance,
  simulateSaveVsInvest,
  simulateSpendingLevel,
  simulateUpgradeHome,
} from './personalFinanceEngine.ts';

function run() {
  // 1. Empty workspace must report hasUserData = false and zero fabricated metrics
  const empty = createEmptyPersonalFinanceWorkspace();
  const emptySummary = calculateDashboardSummary(empty.profile, empty.transactions, '2026-12');
  assert.equal(emptySummary.hasUserData, false);
  assert.equal(emptySummary.monthlyIncome, 0);
  assert.equal(emptySummary.netWorth, 0);
  assert.ok(emptySummary.indicators.every((i) => i.status === 'empty'));

  // 2. Populated dashboard calculates exact net worth, savings rate, DTI and reasoned indicators
  const summary = calculateDashboardSummary(
    {
      ...empty.profile,
      monthlyNetIncome: 3500,
      otherAnnualIncome: 2400, // +200/month => 3700/month
      monthlyFixedExpenses: 1400,
      monthlyVariableExpenses: 700,
      liquidCash: 18000,
      investments: 25000,
      realEstateAssets: 220000,
      otherAssets: 5000,
      debts: [
        {
          id: 'd1',
          name: 'Hipoteca',
          balance: 140000,
          monthlyPayment: 650,
          annualInterestRate: 2.9,
        },
      ],
    },
    [],
    '2026-12'
  );
  assert.equal(summary.hasUserData, true);
  assert.equal(summary.monthlyIncome, 3700);
  assert.equal(summary.totalMonthlyExpenses, 2750);
  assert.equal(summary.monthlySavingsCapacity, 950);
  assert.equal(summary.totalAssets, 268000);
  assert.equal(summary.totalDebt, 140000);
  assert.equal(summary.netWorth, 128000);
  assert.ok(summary.savingsRatePercent > 25);
  assert.ok(summary.emergencyFundMonths > 6.5);
  assert.equal(summary.indicators.find((i) => i.id === 'savings_rate')?.status, 'healthy');
  assert.equal(summary.indicators.find((i) => i.id === 'emergency_fund')?.status, 'healthy');

  // 3. Expense ledger, budgets, overspending alerts, MoM delta & recurring detection
  const txs = [
    {
      id: 't1',
      date: '2026-11-05',
      type: 'expense' as const,
      category: 'suscripciones' as const,
      description: 'Netflix España',
      amount: 17.99,
    },
    {
      id: 't2',
      date: '2026-12-05',
      type: 'expense' as const,
      category: 'suscripciones' as const,
      description: 'Netflix España',
      amount: 17.99,
    },
    {
      id: 't3',
      date: '2026-12-01',
      type: 'income' as const,
      category: 'ingresos' as const,
      description: 'Nómina diciembre',
      amount: 3200,
    },
    {
      id: 't4',
      date: '2026-12-10',
      type: 'expense' as const,
      category: 'alimentacion' as const,
      description: 'Mercadona',
      amount: 540,
    },
  ];
  const ledger = analyzeExpenseLedger(
    txs,
    { alimentacion: 450, suscripciones: 30 },
    '2026-12',
    15
  );
  assert.equal(ledger.monthIncome, 3200);
  assert.equal(ledger.monthExpenses, 557.99);
  assert.equal(ledger.previousMonthExpenses, 17.99);
  assert.equal(ledger.overspendingAlerts.length, 1);
  assert.ok(ledger.overspendingAlerts[0].includes('Alimentación'));
  assert.equal(ledger.recurringExpenses.length, 1);
  assert.equal(ledger.recurringExpenses[0].description, 'Netflix España');

  // 4. European/Spanish bank CSV import
  const csvSample = [
    'Fecha;Concepto;Importe',
    '01/12/2026;Nómina Empresa SL;2.850,50',
    '03/12/2026;MERCADONA MADRID;-112,45',
    '05/12/2026;IBERDROLA CLIENTES;-78,20',
    'bad_row;;abc',
  ].join('\n');
  const parsed = parseBankTransactionsCsv(csvSample);
  assert.equal(parsed.transactions.length, 3);
  assert.equal(parsed.skippedRows, 1);
  assert.equal(parsed.transactions[0].type, 'income');
  assert.equal(parsed.transactions[0].amount, 2850.5);
  assert.equal(parsed.transactions[1].category, 'alimentacion');
  assert.equal(parsed.transactions[2].category, 'suministros');

  // 5. Smart Goal Planner
  const goalAnalysis = calculateGoalPlan(
    {
      id: 'g1',
      type: 'home',
      title: 'Entrada vivienda',
      targetAmount: 60000,
      currentAllocated: 24000,
      targetMonths: 36,
      monthlyContribution: 900,
      expectedAnnualReturnPercent: 2.5,
    },
    1050,
    3500,
    2450
  );
  assert.equal(goalAnalysis.remainingAmount, 36000);
  assert.equal(goalAnalysis.progressPercent, 40);
  assert.ok(goalAnalysis.requiredMonthlySavings > 800 && goalAnalysis.requiredMonthlySavings < 1050);
  assert.equal(goalAnalysis.feasibleWithCurrentCapacity, true);
  assert.equal(goalAnalysis.expenseCutLevers.length, 3);
  assert.equal(goalAnalysis.scenarios.length, 3);

  // 6. All 6 Financial Decision Simulators produce exact 1/3/5/10/20 year horizons
  const buyRent = simulateBuyVsRent({
    propertyPrice: 280000,
    downPayment: 56000,
    buyingCostsPercent: 10,
    mortgageRatePercent: 3.1,
    mortgageYears: 30,
    annualMaintenanceAndTaxEur: 2400,
    annualAppreciationPercent: 2.5,
    initialMonthlyRent: 1200,
    annualRentGrowthPercent: 2.5,
    investmentReturnPercent: 6,
    inflationPercent: 2.2,
  });
  assert.deepEqual(
    buyRent.horizons.map((h) => h.year),
    [1, 3, 5, 10, 20]
  );

  const car = simulateCarCashVsFinance({
    carPrice: 24000,
    downPaymentForFinance: 4000,
    financeRatePercent: 7.5,
    financeYears: 5,
    openingFeePercent: 2,
    investmentReturnPercent: 5,
    inflationPercent: 2.2,
  });
  assert.ok(car.horizons[2].differenceAminusB > 0); // Paying cash beats 7.5% finance vs 5% investment

  const amortize = simulateAmortizeVsInvest({
    lumpSumAvailable: 20000,
    monthlyExtraAmount: 300,
    remainingMortgageBalance: 160000,
    mortgageRatePercent: 2.5,
    remainingMortgageYears: 22,
    investmentReturnPercent: 7,
    capitalGainsTaxPercent: 19,
    inflationPercent: 2.2,
  });
  assert.ok(amortize.horizons[4].optionBNetWorth > amortize.horizons[4].optionANetWorth);

  const saveInv = simulateSaveVsInvest({
    initialCapital: 15000,
    monthlyContribution: 400,
    cashDepositYieldPercent: 2,
    investmentReturnPercent: 7,
    capitalGainsTaxPercent: 19,
    inflationPercent: 2.2,
  });
  assert.ok(saveInv.horizons[4].optionBNetWorth > saveInv.horizons[4].optionANetWorth);

  const upgrade = simulateUpgradeHome({
    currentHomeValue: 240000,
    currentRemainingMortgage: 110000,
    currentMortgageRatePercent: 2.5,
    currentRemainingYears: 18,
    sellingCostsPercent: 4,
    newHomePrice: 380000,
    buyingCostsPercent: 10,
    newMortgageRatePercent: 3.2,
    newMortgageYears: 25,
    extraCashAdded: 30000,
    propertyAppreciationPercent: 2.5,
    investmentReturnPercent: 6,
    inflationPercent: 2.2,
  });
  assert.equal(upgrade.horizons.length, 5);

  const spending = simulateSpendingLevel({
    currentMonthlySavings: 700,
    monthlySpendingDeltaEur: 250,
    investmentReturnPercent: 6,
    inflationPercent: 2.2,
  });
  assert.ok(spending.horizons[3].differenceAminusB > 60000);

  // 7. FIRE & Retirement planner
  const fire = calculateFireAndRetirement({
    currentAge: 35,
    targetRetirementAge: 65,
    currentInvestedCapital: 35000,
    currentLiquidCash: 12000,
    monthlyExpenses: 2000,
    monthlyInvestmentContribution: 900,
    expectedAnnualReturnPercent: 6.5,
    inflationRatePercent: 2.2,
    safeWithdrawalRatePercent: 3.5,
  });
  assert.equal(fire.emergencyFund6m, 12000);
  assert.equal(fire.emergencyFundGap6m, 0);
  assert.ok(fire.fireTargetNumber > 650000);
  assert.ok(fire.yearsToFire !== null && fire.yearsToFire > 10 && fire.yearsToFire < 40);
  assert.ok(fire.projectedRetirementReal > 400000);

  console.log('PERSONAL_FINANCE_ENGINE_TESTS_PASSED');
}

run();
