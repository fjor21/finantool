export type SeoRouteKey =
  | 'inicio'
  | 'finanzas'
  | 'plan'
  | 'analisis'
  | 'asistente'
  | 'informes'
  | 'hipoteca'
  | 'gastos'
  | 'ahorro'
  | 'resumen'
  | 'comparador'
  | 'kit'
  | 'precios'
  | 'guias'
  | 'privacidad'
  | 'terminos'
  | 'aviso-legal';

export interface RouteSeoMeta {
  route: SeoRouteKey;
  path: string;
  title: string;
  description: string;
  breadcrumbLabel: string;
  indexable: boolean;
  sitemapPriority: string;
  sitemapChangeFreq: 'weekly' | 'monthly' | 'yearly';
}

export interface FaqItem {
  question: string;
  answer: string;
}

export const SITE_ORIGIN = 'https://finantool.ai.studio';
export const SITE_NAME = 'FinanTool';

export const ROUTE_SEO_META: Record<SeoRouteKey, RouteSeoMeta> = {
  inicio: {
    route: 'inicio',
    path: '/',
    title: 'FinanTool | Calculadora de Hipoteca, Gastos de Compra y Ahorro en España',
    description:
      'Calcula cuánto dinero necesitas para comprar vivienda en España: cuota de hipoteca, ITP o IVA+AJD, gastos de compraventa y plan de ahorro mensual en euros.',
    breadcrumbLabel: 'Inicio',
    indexable: true,
    sitemapPriority: '1.0',
    sitemapChangeFreq: 'weekly',
  },
  hipoteca: {
    route: 'hipoteca',
    path: '/calculadora-hipoteca',
    title: 'Calculadora de Hipoteca y Capacidad de Compra en España | FinanTool',
    description:
      'Simula tu cuota mensual con sistema francés, calcula cuánto puedes pagar según tus ingresos (ratio DTI 35 %), prueba subidas de tipos (+1 % y +2 %) y obtén tu cuadro de amortización.',
    breadcrumbLabel: 'Calculadora de hipoteca',
    indexable: true,
    sitemapPriority: '0.9',
    sitemapChangeFreq: 'weekly',
  },
  gastos: {
    route: 'gastos',
    path: '/gastos-compra-vivienda',
    title: 'Calculadora de Gastos de Compra de Vivienda en España (ITP, IVA y AJD) | FinanTool',
    description:
      'Desglosa los impuestos y gastos al comprar casa en España: ITP en segunda mano, IVA y AJD en obra nueva, notaría, registro, gestoría y tasación con tipos editables por comunidad.',
    breadcrumbLabel: 'Gastos de compra',
    indexable: true,
    sitemapPriority: '0.9',
    sitemapChangeFreq: 'weekly',
  },
  ahorro: {
    route: 'ahorro',
    path: '/simulador-ahorro-vivienda',
    title: 'Simulador de Ahorro para la Entrada de Vivienda en España | FinanTool',
    description:
      'Calcula cuánto tiempo necesitas para reunir la entrada y los gastos de tu vivienda según tu ahorro inicial, aportación mensual y rentabilidad estimada.',
    breadcrumbLabel: 'Simulador de ahorro',
    indexable: true,
    sitemapPriority: '0.9',
    sitemapChangeFreq: 'weekly',
  },
  resumen: {
    route: 'resumen',
    path: '/resumen-financiero',
    title: 'Resumen Financiero e Informe de Compra de Vivienda en PDF | FinanTool',
    description:
      'Reúne en un solo informe tu capacidad hipotecaria, liquidez necesaria al contado, colchón de emergencia y hoja de ruta de ahorro. Descárgalo en PDF.',
    breadcrumbLabel: 'Resumen financiero',
    indexable: true,
    sitemapPriority: '0.8',
    sitemapChangeFreq: 'weekly',
  },
  analisis: {
    route: 'analisis',
    path: '/analisis-financiero',
    title: 'Índice de Preparación Financiera y Test de Estrés Hipotecario | FinanTool',
    description:
      'Evalúa tu índice de preparación para comprar vivienda (0-100), analiza tus fortalezas y riesgos y simula subidas de tipos, caídas de ingresos o imprevistos.',
    breadcrumbLabel: 'Análisis y estrés',
    indexable: true,
    sitemapPriority: '0.9',
    sitemapChangeFreq: 'weekly',
  },
  asistente: {
    route: 'asistente',
    path: '/asistente-ia',
    title: 'Asistente Financiero IA Contextual para Comprar Vivienda | FinanTool',
    description:
      'Consulta dudas concretas sobre tu capacidad de compra, hipoteca, estrés de tipos y ahorros con contexto estructurado de tus simulaciones y consentimiento RGPD.',
    breadcrumbLabel: 'Asistente IA',
    indexable: true,
    sitemapPriority: '0.8',
    sitemapChangeFreq: 'weekly',
  },
  informes: {
    route: 'informes',
    path: '/informes',
    title: 'Informes en PDF y Exportaciones CSV para Comprar Vivienda | FinanTool',
    description:
      'Descarga tus informes ejecutivos en PDF y exportaciones CSV: escenario hipotecario, análisis de preparación, test de estrés y comparativa de viviendas.',
    breadcrumbLabel: 'Informes',
    indexable: true,
    sitemapPriority: '0.7',
    sitemapChangeFreq: 'monthly',
  },
  precios: {
    route: 'precios',
    path: '/planes-y-precios',
    title: 'Planes y Precios: Gratis, Premium (7,99 €/mes) y Homebuyer Kit (29 €) | FinanTool',
    description:
      'Compara FinanTool Gratis, FinanTool Premium (7,99 €/mes, cancela cuando quieras) y el Homebuyer Kit (29 € pago único) con pago seguro mediante Stripe.',
    breadcrumbLabel: 'Planes y precios',
    indexable: true,
    sitemapPriority: '0.8',
    sitemapChangeFreq: 'weekly',
  },
  guias: {
    route: 'guias',
    path: '/guias',
    title: 'Guías Hipotecarias y de Compra de Vivienda en España | FinanTool',
    description:
      'Guías editoriales rigurosas sobre ITP por comunidades, gastos de compraventa, ahorro necesario, TIN vs TAE y cómo calcular tu hipoteca en España.',
    breadcrumbLabel: 'Guías y artículos',
    indexable: true,
    sitemapPriority: '0.9',
    sitemapChangeFreq: 'weekly',
  },
  finanzas: {
    route: 'finanzas',
    path: '/finanzas-premium',
    title: 'Suite de Finanzas Personales, Presupuesto y Proyección a 20 Años | FinanTool Premium',
    description:
      'Controla tu presupuesto real, patrimonio neto, fondo de emergencia, proyecciones patrimoniales a 20 años, objetivo FIRE y análisis con IA en FinanTool Premium.',
    breadcrumbLabel: 'Finanzas Premium',
    indexable: true,
    sitemapPriority: '0.7',
    sitemapChangeFreq: 'monthly',
  },
  plan: {
    route: 'plan',
    path: '/plan-de-compra',
    title: 'Mi Plan de Compra de Vivienda Paso a Paso | FinanTool',
    description:
      'Organiza tu objetivo de compra de vivienda con seguimiento de ahorros, calendario de liquidez y tareas clave sincronizadas en tu cuenta.',
    breadcrumbLabel: 'Mi plan de compra',
    indexable: true,
    sitemapPriority: '0.7',
    sitemapChangeFreq: 'monthly',
  },
  comparador: {
    route: 'comparador',
    path: '/comparador-viviendas',
    title: 'Comparador de Viviendas e Hipotecas en Paralelo | FinanTool Premium',
    description:
      'Compara hasta 5 pisos en paralelo por precio, liquidez inicial necesaria, cuota mensual, intereses totales y ratio de endeudamiento con exportación a CSV.',
    breadcrumbLabel: 'Comparador de viviendas',
    indexable: true,
    sitemapPriority: '0.7',
    sitemapChangeFreq: 'monthly',
  },
  kit: {
    route: 'kit',
    path: '/homebuyer-kit',
    title: 'Homebuyer Kit (29 € pago único) — Suite Completa para Comprar Vivienda en España | FinanTool',
    description:
      'Analizador de viabilidad inmobiliaria, comparador de ofertas bancarias, simulador de estrés de tipos, checklist de 9 etapas en España, analizador documental e informe PDF.',
    breadcrumbLabel: 'Homebuyer Kit',
    indexable: true,
    sitemapPriority: '0.8',
    sitemapChangeFreq: 'weekly',
  },
  privacidad: {
    route: 'privacidad',
    path: '/privacidad',
    title: 'Política de Privacidad y Almacenamiento Local | FinanTool',
    description:
      'Información sobre el tratamiento de datos personales, almacenamiento local en el navegador, Firebase y pagos mediante Stripe en FinanTool.',
    breadcrumbLabel: 'Política de privacidad',
    indexable: true,
    sitemapPriority: '0.3',
    sitemapChangeFreq: 'yearly',
  },
  terminos: {
    route: 'terminos',
    path: '/terminos',
    title: 'Términos de Uso y Condiciones de Contratación | FinanTool',
    description:
      'Condiciones generales de uso, suscripción FinanTool Premium, compra única Homebuyer Kit y carácter orientativo de las simulaciones financieras.',
    breadcrumbLabel: 'Términos de uso',
    indexable: true,
    sitemapPriority: '0.3',
    sitemapChangeFreq: 'yearly',
  },
  'aviso-legal': {
    route: 'aviso-legal',
    path: '/aviso-legal',
    title: 'Aviso Legal y Transparencia | FinanTool',
    description:
      'Información legal general, condiciones de acceso, uso de almacenamiento técnico necesario y canales de contacto de FinanTool.',
    breadcrumbLabel: 'Aviso legal',
    indexable: true,
    sitemapPriority: '0.3',
    sitemapChangeFreq: 'yearly',
  },
};

export const ALL_SEO_ROUTES: SeoRouteKey[] = Object.keys(
  ROUTE_SEO_META
) as SeoRouteKey[];

const PATH_TO_ROUTE: Record<string, SeoRouteKey> = {
  ...Object.values(ROUTE_SEO_META).reduce<Record<string, SeoRouteKey>>(
    (acc, item) => {
      acc[item.path] = item.route;
      return acc;
    },
    {}
  ),
  '/resumen': 'resumen',
};

const LEGACY_HASH_TO_ROUTE: Record<string, SeoRouteKey> = {
  inicio: 'inicio',
  finanzas: 'finanzas',
  plan: 'plan',
  analisis: 'analisis',
  asistente: 'asistente',
  informes: 'informes',
  hipoteca: 'hipoteca',
  gastos: 'gastos',
  ahorro: 'ahorro',
  resumen: 'resumen',
  comparador: 'comparador',
  kit: 'kit',
  precios: 'precios',
  guias: 'guias',
  privacidad: 'privacidad',
  terminos: 'terminos',
  'aviso-legal': 'aviso-legal',
};

export function normalizePathname(pathname: string): string {
  const cleaned = pathname.trim().replace(/\/+$/, '');
  return cleaned === '' ? '/' : cleaned;
}

export function resolveRouteFromPathname(pathname: string): SeoRouteKey | null {
  const normalized = normalizePathname(pathname).toLowerCase();
  return PATH_TO_ROUTE[normalized] ?? null;
}

export function resolveRouteFromHash(hash: string): SeoRouteKey | null {
  const cleanHash = hash.replace(/^#\/?/, '').split('?')[0].toLowerCase();
  if (!cleanHash) return null;
  return LEGACY_HASH_TO_ROUTE[cleanHash] ?? null;
}

export function resolveRouteFromLocation(
  pathname: string,
  hash: string
): SeoRouteKey {
  // Legacy hash takes priority if present (preserves existing bookmarks & Stripe return hashes like #precios?checkout=success)
  const fromHash = resolveRouteFromHash(hash);
  if (fromHash) {
    return fromHash;
  }
  const fromPath = resolveRouteFromPathname(pathname);
  if (fromPath) {
    return fromPath;
  }
  return 'inicio';
}

export function getPathForRoute(route: SeoRouteKey): string {
  return ROUTE_SEO_META[route]?.path ?? '/';
}

export function getCanonicalUrlForRoute(
  route: SeoRouteKey,
  origin: string = SITE_ORIGIN
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const path = getPathForRoute(route);
  return path === '/' ? `${cleanOrigin}/` : `${cleanOrigin}${path}`;
}

export const HOME_FAQ_ITEMS: FaqItem[] = [
  {
    question: '¿Cuánto dinero necesito ahorrado para comprar una casa en España?',
    answer:
      'Como referencia habitual en España, la mayoría de bancos financian hasta el 80 % del menor valor entre precio de compra y tasación. Eso implica aportar el 20 % de entrada más entre un 8 % y un 12 % adicional en impuestos (ITP o IVA+AJD) y gastos de compraventa, es decir, alrededor de un 30 % del precio de la vivienda más un colchón de emergencia.',
  },
  {
    question: '¿Qué diferencia hay entre el ITP y el IVA + AJD al comprar vivienda?',
    answer:
      'En vivienda de segunda mano se paga el Impuesto de Transmisiones Patrimoniales (ITP), cuyo tipo fija cada comunidad autónoma y puede tener bonificaciones por edad o vivienda habitual. En vivienda de obra nueva se paga IVA (10 % con carácter general en península y Baleares, o IGIC en Canarias) más el Impuesto de Actos Jurídicos Documentados (AJD) fijado por cada comunidad.',
  },
  {
    question: '¿Qué gastos paga el comprador y cuáles paga el banco según la ley hipotecaria?',
    answer:
      'Con la Ley 5/2019 (LCCI), los gastos de formalización del préstamo hipotecario (notaría, registro, gestoría y AJD de la hipoteca) los asume el banco, mientras que el comprador paga la tasación y todos los impuestos y gastos de la compraventa (ITP o IVA+AJD, notaría de compraventa, registro de la propiedad y gestoría de compraventa).',
  },
  {
    question: '¿Las calculadoras principales de FinanTool son gratuitas y requieren registro?',
    answer:
      'Sí. Puedes usar sin crear cuenta ni introducir tarjeta la calculadora de hipoteca y capacidad de compra, la calculadora de gastos de compra, el simulador de ahorro y el resumen financiero con informe PDF. Tus datos se guardan localmente en tu navegador hasta que decidas crear una cuenta.',
  },
  {
    question: '¿Cuál es la diferencia entre FinanTool Premium (7,99 €/mes) y el Homebuyer Kit (29 €)?',
    answer:
      'Son productos independientes. FinanTool Premium es una suscripción mensual (7,99 €/mes, cancelable en cualquier momento) para gestionar tus finanzas personales, patrimonio a 20 años, presupuesto, asistente financiero con IA y comparador de hasta 5 viviendas en paralelo. El Homebuyer Kit es un pago único de 29 € con acceso permanente a herramientas específicas de compra de vivienda: analizador integral de viabilidad, comparador de bancos, simulador de estrés de tipos, checklist de 9 etapas y analizador de contratos y notas simples.',
  },
  {
    question: '¿Cómo funcionan los pagos y la cancelación de Premium?',
    answer:
      'Todos los cobros se procesan de forma segura mediante Stripe Checkout. FinanTool no almacena datos de tu tarjeta. Si contratas Premium, puedes cancelar la renovación en un clic desde el Portal de Facturación de Stripe dentro de tu cuenta, manteniendo acceso hasta el final del periodo ya pagado.',
  },
];

export function buildWebApplicationJsonLd(origin: string = SITE_ORIGIN) {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SITE_NAME,
    url: `${cleanOrigin}/`,
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web',
    inLanguage: 'es-ES',
    description: ROUTE_SEO_META.inicio.description,
    offers: [
      {
        '@type': 'Offer',
        name: 'FinanTool Gratis',
        price: '0',
        priceCurrency: 'EUR',
      },
      {
        '@type': 'Offer',
        name: 'FinanTool Premium',
        price: '7.99',
        priceCurrency: 'EUR',
      },
      {
        '@type': 'Offer',
        name: 'Homebuyer Kit',
        price: '29',
        priceCurrency: 'EUR',
      },
    ],
  };
}

export function buildFaqPageJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: HOME_FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

export function buildBreadcrumbJsonLd(
  route: SeoRouteKey,
  origin: string = SITE_ORIGIN
) {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const items = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Inicio',
      item: `${cleanOrigin}/`,
    },
  ];
  if (route !== 'inicio') {
    const meta = ROUTE_SEO_META[route];
    items.push({
      '@type': 'ListItem',
      position: 2,
      name: meta.breadcrumbLabel,
      item: getCanonicalUrlForRoute(route, cleanOrigin),
    });
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items,
  };
}

export function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function injectRouteSeoIntoHtml(
  html: string,
  route: SeoRouteKey,
  origin: string = SITE_ORIGIN
): string {
  const meta = ROUTE_SEO_META[route] ?? ROUTE_SEO_META.inicio;
  const canonicalUrl = getCanonicalUrlForRoute(meta.route, origin);
  const safeTitle = escapeHtmlAttribute(meta.title);
  const safeDesc = escapeHtmlAttribute(meta.description);
  const safeCanonical = escapeHtmlAttribute(canonicalUrl);

  let updated = html;

  updated = updated.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${safeTitle}</title>`
  );
  updated = updated.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${safeCanonical}" />`
  );
  updated = updated.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${safeTitle}" />`
  );
  updated = updated.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${safeDesc}" />`
  );

  if (/<link\s+rel="canonical"[^>]*>/i.test(updated)) {
    updated = updated.replace(
      /<link\s+rel="canonical"[^>]*>/i,
      `<link rel="canonical" href="${safeCanonical}" />`
    );
  } else {
    updated = updated.replace(
      /<\/head>/i,
      `  <link rel="canonical" href="${safeCanonical}" />\n  </head>`
    );
  }

  return updated;
}

export function buildSitemapXml(
  origin: string = SITE_ORIGIN,
  lastmod: string = new Date().toISOString().slice(0, 10)
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const urls = ALL_SEO_ROUTES.map((key) => ROUTE_SEO_META[key])
    .filter((meta) => meta.indexable)
    .map((meta) => {
      const loc = getCanonicalUrlForRoute(meta.route, cleanOrigin);
      return [
        '  <url>',
        `    <loc>${loc}</loc>`,
        `    <lastmod>${lastmod}</lastmod>`,
        `    <changefreq>${meta.sitemapChangeFreq}</changefreq>`,
        `    <priority>${meta.sitemapPriority}</priority>`,
        '  </url>',
      ].join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    '</urlset>',
  ].join('\n');
}
