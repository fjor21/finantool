import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACTIVE_CLOUD_SYNC_LIMITS,
  EXPANDED_CLOUD_SYNC_LIMITS,
  validateHomebuyerWorkspaceForCloudSync,
  validatePurchasePlanForCloudSync,
  validateSavingsEntryForCloudSync,
  validateScenarioForCloudSync,
} from './cloudSyncLimits';
import { mergeScenariosForCloudSync } from './firestoreSync';
import { mergePurchasePlansSnapshot } from './purchasePlanSync';
import { createDefaultPurchasePlanInputs } from '../utils/purchasePlanEngine';
import { createInitialHomebuyerWorkspace } from '../utils/homebuyerKitEngine';
import { formatEUR, formatNumberES } from '../utils/finance';
import { resolveRouteFromPathname } from '../utils/seo';

test('25 M€ scenario is blocked under active 10 M€ rules and NEVER mutated', () => {
  const localScenario = {
    id: 'luxury-villa-25m',
    input: {
      name: 'Villa 25M',
      propertyPrice: 25_000_000,
      downPaymentAvailable: 5_000_000,
      expenseRatePercent: 10,
      annualInterestRate: 3.1,
      durationYears: 25,
    },
    inComparator: true,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-02T10:00:00.000Z',
  };

  const validationActive = validateScenarioForCloudSync(
    localScenario,
    ACTIVE_CLOUD_SYNC_LIMITS
  );
  assert.equal(validationActive.ok, false);
  assert.equal(validationActive.blockedFields[0]?.field, 'propertyPrice');
  assert.match(validationActive.blockedFields[0]?.reason ?? '', /25\.000\.000/);

  // Expanded prepared rules accept 25 M€ and up to 100 M€
  const validationExpanded = validateScenarioForCloudSync(
    localScenario,
    EXPANDED_CLOUD_SYNC_LIMITS
  );
  assert.equal(validationExpanded.ok, true);

  // Merge must preserve exact 25 M€ and never upload a truncated 10 M€ record
  const mergedResult = mergeScenariosForCloudSync({
    cloudScenarios: [
      {
        ...localScenario,
        input: { ...localScenario.input, propertyPrice: 10_000_000 },
        updatedAt: '2026-01-01T12:00:00.000Z',
        localOriginId: localScenario.id,
      },
    ],
    localScenarios: [localScenario],
    migratedOriginIds: [localScenario.id],
    dirtyOriginIds: [localScenario.id],
    blockedOriginIds: [localScenario.id],
    limits: ACTIVE_CLOUD_SYNC_LIMITS,
  });

  assert.equal(mergedResult.toUpload.length, 0);
  assert.equal(mergedResult.blockedItems.length, 1);
  assert.equal(mergedResult.merged[0]?.input.propertyPrice, 25_000_000);
});

test('purchase plan with 25 M€ price, 120 M€ savings, and 2 M€/month income stays intact and blocked', () => {
  const highValuePlan = createDefaultPurchasePlanInputs({
    id: 'primary',
    targetPropertyPrice: 25_000_000,
    currentSavings: 120_000_000,
    monthlyNetHouseholdIncome: 2_000_000,
    notaryFee: 450_000,
    updatedAt: '2026-01-03T10:00:00.000Z',
  });

  const activeCheck = validatePurchasePlanForCloudSync(
    highValuePlan,
    ACTIVE_CLOUD_SYNC_LIMITS
  );
  assert.equal(activeCheck.ok, false);
  const blockedNames = activeCheck.blockedFields.map((f) => f.field);
  assert.ok(blockedNames.includes('targetPropertyPrice'));
  assert.ok(blockedNames.includes('currentSavings'));
  assert.ok(blockedNames.includes('monthlyNetHouseholdIncome'));
  assert.ok(blockedNames.includes('notaryFee'));

  // Under prepared expanded rules (100 M€ / 250 M€ / 5 M€ / 1 M€) it passes cleanly
  const expandedCheck = validatePurchasePlanForCloudSync(
    highValuePlan,
    EXPANDED_CLOUD_SYNC_LIMITS
  );
  assert.equal(expandedCheck.ok, true);

  // Merge must NOT overwrite blocked local primary plan with an older cloud plan
  const cloudOlder = createDefaultPurchasePlanInputs({
    id: 'primary',
    targetPropertyPrice: 10_000_000,
    currentSavings: 50_000_000,
    updatedAt: '2026-01-01T10:00:00.000Z',
  });

  const mergeRes = mergePurchasePlansSnapshot({
    cloudPlans: [cloudOlder],
    localPlans: [highValuePlan],
    isPremium: true,
    syncMeta: {
      migratedPlanIds: ['primary'],
      dirtyPlanIds: [],
      blockedPlanIds: ['primary'],
      pendingDeletedPlanIds: [],
      dirtySnapshotsByPlanId: {},
      lastSyncedAt: '',
    },
  });

  const kept = mergeRes.mergedPlans.find((p) => p.id === 'primary');
  assert.equal(kept?.targetPropertyPrice, 25_000_000);
  assert.equal(kept?.currentSavings, 120_000_000);
});

test('savings snapshot and homebuyer workspace respect active vs expanded limits', () => {
  const bigSnapshot = {
    id: 'sav_1',
    monthLabel: '2026-12',
    amountEur: 90_000_000,
    note: 'Patrimonio',
    recordedAt: '2026-12-01T10:00:00.000Z',
  };
  assert.equal(
    validateSavingsEntryForCloudSync(bigSnapshot, ACTIVE_CLOUD_SYNC_LIMITS).ok,
    false
  );
  assert.equal(
    validateSavingsEntryForCloudSync(bigSnapshot, EXPANDED_CLOUD_SYNC_LIMITS).ok,
    true
  );

  const ws = createInitialHomebuyerWorkspace();
  ws.earlyRepaymentAmount = 18_000_000;
  assert.equal(
    validateHomebuyerWorkspaceForCloudSync(ws, ACTIVE_CLOUD_SYNC_LIMITS).ok,
    false
  );
  assert.equal(
    validateHomebuyerWorkspaceForCloudSync(ws, EXPANDED_CLOUD_SYNC_LIMITS).ok,
    true
  );
});

test('Spanish 4-digit thousands grouping is always active', () => {
  assert.match(formatNumberES(2900), /^2\.900$/);
  assert.match(formatEUR(1000), /1\.000/);
  assert.match(formatEUR(25000000), /25\.000\.000/);
});

test('/resumen route alias resolves to dashboard view', () => {
  assert.equal(resolveRouteFromPathname('/resumen'), 'resumen');
  assert.equal(resolveRouteFromPathname('/resumen-financiero'), 'resumen');
});
