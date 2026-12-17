import { BillingPlanId } from './billing';

export type FeatureKey =
  | 'property_comparator'
  | 'csv_export'
  | 'scenario_history'
  | 'cloud_sync'
  | 'homebuyer_kit'
  | 'purchase_plan_multi'
  | 'purchase_plan_advanced'
  | 'purchase_plan_pdf'
  | 'purchase_plan_history'
  | 'purchase_plan_tasks_full';

export type EntitlementSource =
  | 'stripe_verified'
  | 'unauthenticated'
  | 'error';

export interface UserEntitlements {
  activePlan: BillingPlanId;
  hasPurchasedKit: boolean;
  source: EntitlementSource;
}

export const EMPTY_FREE_ENTITLEMENTS: UserEntitlements = {
  activePlan: 'free',
  hasPurchasedKit: false,
  source: 'unauthenticated',
};

const PREMIUM_FEATURES: ReadonlySet<FeatureKey> = new Set([
  'property_comparator',
  'csv_export',
  'scenario_history',
  'cloud_sync',
  'purchase_plan_multi',
  'purchase_plan_advanced',
  'purchase_plan_pdf',
  'purchase_plan_history',
  'purchase_plan_tasks_full',
]);

/**
 * Resuelve los permisos activos exclusivamente a partir del estado verificado
 * por el servidor (`source === 'stripe_verified'`).
 * Cualquier otro estado mantiene bloqueadas las funciones de pago.
 */
export function resolveUserEntitlements(
  serverState?: Partial<UserEntitlements> | null
): UserEntitlements {
  if (serverState?.source === 'stripe_verified') {
    const activePlan: BillingPlanId =
      serverState.activePlan === 'premium' ? 'premium' : 'free';
    return {
      activePlan,
      hasPurchasedKit: Boolean(serverState.hasPurchasedKit),
      source: 'stripe_verified',
    };
  }

  return {
    activePlan: 'free',
    hasPurchasedKit: false,
    source: serverState?.source === 'error' ? 'error' : 'unauthenticated',
  };
}

export function canAccessFeature(
  entitlements: UserEntitlements,
  feature: FeatureKey
): boolean {
  if (entitlements.source !== 'stripe_verified') {
    return false;
  }

  if (feature === 'homebuyer_kit') {
    // Regla comercial: el Kit (29 €) es independiente; Premium NO lo incluye.
    return entitlements.hasPurchasedKit === true;
  }

  if (PREMIUM_FEATURES.has(feature)) {
    // Regla comercial: comprar el Kit NO concede Premium.
    return entitlements.activePlan === 'premium';
  }

  return true;
}
