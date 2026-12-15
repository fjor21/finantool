import { BillingPlanId } from './billing';

export type FeatureKey =
  | 'property_comparator'
  | 'csv_export'
  | 'scenario_history'
  | 'homebuyer_kit';

export type EntitlementSource = 'prelaunch_open' | 'stripe_verified';

export interface UserEntitlements {
  activePlan: BillingPlanId;
  hasPurchasedKit: boolean;
  source: EntitlementSource;
}

const PREMIUM_FEATURES: ReadonlySet<FeatureKey> = new Set([
  'property_comparator',
  'csv_export',
  'scenario_history',
]);

/**
 * Resuelve los permisos activos del usuario.
 * En fase previa a la activación de Stripe y autenticación, todas las utilidades
 * están habilitadas sin restricciones de pago. Al conectar Stripe + Auth,
 * bastará con pasar el estado verificado del backend con source = 'stripe_verified'.
 */
export function resolveUserEntitlements(
  serverState?: Partial<UserEntitlements>
): UserEntitlements {
  if (serverState?.source === 'stripe_verified') {
    return {
      activePlan: serverState.activePlan ?? 'free',
      hasPurchasedKit: Boolean(serverState.hasPurchasedKit),
      source: 'stripe_verified',
    };
  }

  return {
    activePlan: 'free',
    hasPurchasedKit: false,
    source: 'prelaunch_open',
  };
}

export function canAccessFeature(
  entitlements: UserEntitlements,
  feature: FeatureKey
): boolean {
  if (entitlements.source === 'prelaunch_open') {
    return true;
  }

  if (feature === 'homebuyer_kit') {
    return entitlements.hasPurchasedKit || entitlements.activePlan === 'premium';
  }

  if (PREMIUM_FEATURES.has(feature)) {
    return entitlements.activePlan === 'premium';
  }

  return true;
}
