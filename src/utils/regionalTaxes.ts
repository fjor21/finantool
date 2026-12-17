import {
  AUTONOMOUS_COMMUNITIES,
  type AutonomousCommunity,
  type PropertyType,
  clampNumber,
  formatPercentES,
} from './finance';

/**
 * Configuración centralizada de impuestos y gastos estimados de compraventa.
 *
 * IMPORTANTE SOBRE TRANSPARENCIA FISCAL:
 * Los tipos impositivos de ITP y AJD en España dependen de la normativa vigente
 * de cada Comunidad Autónoma y de las circunstancias personales del comprador
 * (edad, vivienda habitual, VPO, familia numerosa, valor de referencia catastral).
 * Por ello, FinanTool NO presenta ningún porcentaje como tarifa oficial definitiva:
 * cada comunidad cuenta con una estimación orientativa editable y un aviso claro
 * de verificación obligatoria antes de firmar.
 */
export interface RegionalTaxProfile {
  community: AutonomousCommunity;
  taxAuthorityLabel: string;
  /** Indica si existe una tasa general verificada automáticamente en tiempo real. */
  hasVerifiedOfficialRate: boolean;
  /** Estimación orientativa editable de ITP para segunda mano (%). */
  editableItpEstimatePercent: number;
  /** Estimación orientativa editable de IVA para obra nueva (%). */
  editableIvaEstimatePercent: number;
  /** Estimación orientativa editable de AJD para obra nueva (%). */
  editableAjdEstimatePercent: number;
  /** Aranceles y honorarios orientativos editables (EUR). */
  defaultFees: {
    notaryFee: number;
    registryFee: number;
    agencyFee: number;
    appraisalFee: number;
    otherFees: number;
  };
  verificationNote: string;
}

export interface ClosingCostsOverrides {
  itpRatePercent?: number;
  ivaRatePercent?: number;
  ajdRatePercent?: number;
  notaryFee?: number;
  registryFee?: number;
  agencyFee?: number;
  appraisalFee?: number;
  otherFees?: number;
}

export interface ClosingCostsBreakdown {
  community: AutonomousCommunity;
  propertyType: PropertyType;
  taxAuthorityLabel: string;
  isVerifiedOfficialRate: boolean;
  verificationNotice: string;
  primaryTaxLabel: string;
  primaryTaxRatePercent: number;
  primaryTaxAmount: number;
  secondaryTaxLabel: string | null;
  secondaryTaxRatePercent: number | null;
  secondaryTaxAmount: number;
  totalTaxes: number;
  notaryFee: number;
  registryFee: number;
  agencyFee: number;
  appraisalFee: number;
  otherFees: number;
  totalAdminFees: number;
  totalClosingCosts: number;
  effectiveCostPercent: number;
}

const DEFAULT_EDITABLE_ADMIN_FEES: RegionalTaxProfile['defaultFees'] = {
  notaryFee: 950,
  registryFee: 600,
  agencyFee: 450,
  appraisalFee: 400,
  otherFees: 150,
};

const TAX_AUTHORITY_NAMES: Record<AutonomousCommunity, string> = {
  'Andalucía': 'Agencia Tributaria de Andalucía',
  'Aragón': 'Dirección General de Tributos de Aragón',
  'Asturias (Principado de)': 'Ente Público de Servicios Tributarios del Principado de Asturias',
  'Balears (Illes)': 'Agència Tributària de les Illes Balears (ATIB)',
  'Canarias': 'Agencia Tributaria Canaria',
  'Cantabria': 'Agencia Cántabra de Administración Tributaria (ACAT)',
  'Castilla-La Mancha': 'Portal Tributario de Castilla-La Mancha',
  'Castilla y León': 'Dirección General de Tributos de Castilla y León',
  'Cataluña': 'Agència Tributària de Catalunya (ATC)',
  'Ceuta': 'Servicios Tributarios de la Ciudad Autónoma de Ceuta',
  'Comunitat Valenciana': 'Agència Tributària Valenciana (ATV)',
  'Extremadura': 'Dirección General de Tributos de Extremadura',
  'Galicia': 'Axencia Tributaria de Galicia (Atriga)',
  'Madrid (Comunidad de)': 'Dirección General de Tributos de la Comunidad de Madrid',
  'Melilla': 'Dirección General de Ingresos Públicos de Melilla',
  'Murcia (Región de)': 'Agencia Tributaria de la Región de Murcia',
  'Navarra (Comunidad Foral de)': 'Hacienda Foral de Navarra',
  'País Vasco': 'Haciendas Forales (Álava, Bizkaia y Gipuzkoa)',
  'Rioja (La)': 'Dirección General de Tributos de La Rioja',
};

/**
 * Estimación orientativa común editable cuando no existe verificación fiscal automática
 * vinculada a la normativa y perfil concreto del comprador.
 */
export const DEFAULT_EDITABLE_TAX_ESTIMATE = {
  itpRatePercent: 8.0,
  ivaRatePercent: 10.0,
  ajdRatePercent: 1.0,
} as const;

export const REGIONAL_TAX_CONFIG: Record<
  AutonomousCommunity,
  RegionalTaxProfile
> = Object.fromEntries(
  AUTONOMOUS_COMMUNITIES.map((community) => [
    community,
    {
      community,
      taxAuthorityLabel: TAX_AUTHORITY_NAMES[community],
      hasVerifiedOfficialRate: false,
      editableItpEstimatePercent: DEFAULT_EDITABLE_TAX_ESTIMATE.itpRatePercent,
      editableIvaEstimatePercent: DEFAULT_EDITABLE_TAX_ESTIMATE.ivaRatePercent,
      editableAjdEstimatePercent: DEFAULT_EDITABLE_TAX_ESTIMATE.ajdRatePercent,
      defaultFees: { ...DEFAULT_EDITABLE_ADMIN_FEES },
      verificationNote:
        community === 'Canarias'
          ? `No hay tipo oficial verificado automáticamente para ${community} (en obra nueva suele aplicarse IGIC en lugar de IVA y posibles tipos reducidos). Ajusta manualmente los porcentajes editables y confírmalos con ${TAX_AUTHORITY_NAMES[community]} o tu notaría.`
          : `Estimación orientativa editable: FinanTool no verifica en tiempo real las tarifas autonómicas vigentes ni tus posibles bonificaciones en ${community}. Ajusta los porcentajes si conoces tu tipo aplicable y compruébalo con ${TAX_AUTHORITY_NAMES[community]} o tu notaría.`,
    } satisfies RegionalTaxProfile,
  ])
) as Record<AutonomousCommunity, RegionalTaxProfile>;

export function getRegionalTaxProfile(
  community: AutonomousCommunity
): RegionalTaxProfile {
  return REGIONAL_TAX_CONFIG[community] ?? REGIONAL_TAX_CONFIG['Madrid (Comunidad de)'];
}

export function getDefaultClosingCostOverrides(
  community: AutonomousCommunity
): Required<ClosingCostsOverrides> {
  const profile = getRegionalTaxProfile(community);
  return {
    itpRatePercent: profile.editableItpEstimatePercent,
    ivaRatePercent: profile.editableIvaEstimatePercent,
    ajdRatePercent: profile.editableAjdEstimatePercent,
    notaryFee: profile.defaultFees.notaryFee,
    registryFee: profile.defaultFees.registryFee,
    agencyFee: profile.defaultFees.agencyFee,
    appraisalFee: profile.defaultFees.appraisalFee,
    otherFees: profile.defaultFees.otherFees,
  };
}

/**
 * Calcula el desglose completo de impuestos y gastos estimados de compraventa
 * distinguiendo impuestos, notaría, registro, gestoría, tasación y otros costes.
 */
export function estimateClosingCosts(
  propertyPrice: number,
  community: AutonomousCommunity,
  propertyType: PropertyType,
  overrides: ClosingCostsOverrides = {}
): ClosingCostsBreakdown {
  const profile = getRegionalTaxProfile(community);
  const price = Math.max(0, Number.isFinite(propertyPrice) ? propertyPrice : 0);

  const itpRatePercent = clampNumber(
    overrides.itpRatePercent ?? profile.editableItpEstimatePercent,
    0,
    25
  );
  const ivaRatePercent = clampNumber(
    overrides.ivaRatePercent ?? profile.editableIvaEstimatePercent,
    0,
    25
  );
  const ajdRatePercent = clampNumber(
    overrides.ajdRatePercent ?? profile.editableAjdEstimatePercent,
    0,
    10
  );

  const notaryFee = Math.max(
    0,
    Number.isFinite(overrides.notaryFee ?? profile.defaultFees.notaryFee)
      ? (overrides.notaryFee ?? profile.defaultFees.notaryFee)
      : profile.defaultFees.notaryFee
  );
  const registryFee = Math.max(
    0,
    Number.isFinite(overrides.registryFee ?? profile.defaultFees.registryFee)
      ? (overrides.registryFee ?? profile.defaultFees.registryFee)
      : profile.defaultFees.registryFee
  );
  const agencyFee = Math.max(
    0,
    Number.isFinite(overrides.agencyFee ?? profile.defaultFees.agencyFee)
      ? (overrides.agencyFee ?? profile.defaultFees.agencyFee)
      : profile.defaultFees.agencyFee
  );
  const appraisalFee = Math.max(
    0,
    Number.isFinite(overrides.appraisalFee ?? profile.defaultFees.appraisalFee)
      ? (overrides.appraisalFee ?? profile.defaultFees.appraisalFee)
      : profile.defaultFees.appraisalFee
  );
  const otherFees = Math.max(
    0,
    Number.isFinite(overrides.otherFees ?? profile.defaultFees.otherFees)
      ? (overrides.otherFees ?? profile.defaultFees.otherFees)
      : profile.defaultFees.otherFees
  );

  let primaryTaxLabel = '';
  let primaryTaxRatePercent = 0;
  let primaryTaxAmount = 0;
  let secondaryTaxLabel: string | null = null;
  let secondaryTaxRatePercent: number | null = null;
  let secondaryTaxAmount = 0;

  if (propertyType === 'second-hand') {
    primaryTaxRatePercent = itpRatePercent;
    primaryTaxLabel = `ITP estimado (${formatPercentES(itpRatePercent, 2)})`;
    primaryTaxAmount = (price * itpRatePercent) / 100;
  } else {
    primaryTaxRatePercent = ivaRatePercent;
    primaryTaxLabel = `${
      community === 'Canarias' ? 'Impuesto indirecto (IVA/IGIC est.)' : 'IVA estimado'
    } (${formatPercentES(ivaRatePercent, 2)})`;
    primaryTaxAmount = (price * ivaRatePercent) / 100;
    secondaryTaxRatePercent = ajdRatePercent;
    secondaryTaxLabel = `AJD estimado (${formatPercentES(ajdRatePercent, 2)})`;
    secondaryTaxAmount = (price * ajdRatePercent) / 100;
  }

  const totalTaxes = primaryTaxAmount + secondaryTaxAmount;
  const totalAdminFees =
    notaryFee + registryFee + agencyFee + appraisalFee + otherFees;
  const totalClosingCosts = totalTaxes + totalAdminFees;
  const effectiveCostPercent = price > 0 ? (totalClosingCosts / price) * 100 : 0;

  return {
    community,
    propertyType,
    taxAuthorityLabel: profile.taxAuthorityLabel,
    isVerifiedOfficialRate: profile.hasVerifiedOfficialRate,
    verificationNotice: profile.verificationNote,
    primaryTaxLabel,
    primaryTaxRatePercent,
    primaryTaxAmount,
    secondaryTaxLabel,
    secondaryTaxRatePercent,
    secondaryTaxAmount,
    totalTaxes,
    notaryFee,
    registryFee,
    agencyFee,
    appraisalFee,
    otherFees,
    totalAdminFees,
    totalClosingCosts,
    effectiveCostPercent,
  };
}
