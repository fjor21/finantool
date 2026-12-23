import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  ALL_SEO_ROUTES,
  HOME_FAQ_ITEMS,
  ROUTE_SEO_META,
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  buildSitemapXml,
  buildWebApplicationJsonLd,
  getCanonicalUrlForRoute,
  getPathForRoute,
  injectRouteSeoIntoHtml,
  resolveRouteFromLocation,
} from './seo.ts';
import {
  calculateMortgageAffordability,
  calculatePurchaseCosts,
  calculateSavingsSimulation,
} from './finance.ts';
import { createApp } from '../../server.ts';

test('SEO routes have unique paths, titles, and Spanish descriptions', () => {
  const paths = new Set<string>();
  const titles = new Set<string>();
  const descriptions = new Set<string>();

  for (const key of ALL_SEO_ROUTES) {
    const meta = ROUTE_SEO_META[key];
    assert.ok(meta.path.startsWith('/'), `${key} path must start with /`);
    assert.ok(meta.title.length >= 25 && meta.title.length <= 105, `${key} title length`);
    assert.ok(meta.description.length >= 70 && meta.description.length <= 210, `${key} description length`);
    assert.equal(paths.has(meta.path), false, `duplicate path: ${meta.path}`);
    assert.equal(titles.has(meta.title), false, `duplicate title: ${meta.title}`);
    assert.equal(descriptions.has(meta.description), false, `duplicate description: ${meta.description}`);
    paths.add(meta.path);
    titles.add(meta.title);
    descriptions.add(meta.description);
  }
});

test('resolveRouteFromLocation supports clean SEO paths and legacy hash URLs', () => {
  assert.equal(resolveRouteFromLocation('/', ''), 'inicio');
  assert.equal(resolveRouteFromLocation('/calculadora-hipoteca', ''), 'hipoteca');
  assert.equal(resolveRouteFromLocation('/gastos-compra-vivienda/', ''), 'gastos');
  assert.equal(resolveRouteFromLocation('/simulador-ahorro-vivienda', ''), 'ahorro');
  assert.equal(resolveRouteFromLocation('/analisis-financiero', ''), 'analisis');
  assert.equal(resolveRouteFromLocation('/asistente-ia', ''), 'asistente');
  assert.equal(resolveRouteFromLocation('/informes', ''), 'informes');
  assert.equal(resolveRouteFromLocation('/planes-y-precios', ''), 'precios');
  assert.equal(resolveRouteFromLocation('/homebuyer-kit', ''), 'kit');
  assert.equal(resolveRouteFromLocation('/aviso-legal', ''), 'aviso-legal');

  // Legacy Stripe return & bookmark hashes still resolve accurately
  assert.equal(resolveRouteFromLocation('/', '#hipoteca'), 'hipoteca');
  assert.equal(
    resolveRouteFromLocation('/', '#precios?checkout=success&session_id=cs_live_123'),
    'precios'
  );
  assert.equal(resolveRouteFromLocation('/', '#precios?portal=return'), 'precios');
  assert.equal(resolveRouteFromLocation('/ruta-desconocida', ''), 'inicio');
});

test('Structured data builders and sitemap XML output valid Spanish schema', () => {
  const webApp = buildWebApplicationJsonLd('https://finantool.ai.studio');
  assert.equal(webApp['@type'], 'WebApplication');
  assert.equal(webApp.offers.length, 3);

  const faq = buildFaqPageJsonLd();
  assert.equal(faq['@type'], 'FAQPage');
  assert.equal(faq.mainEntity.length, HOME_FAQ_ITEMS.length);
  assert.ok(faq.mainEntity.length >= 5);

  const crumb = buildBreadcrumbJsonLd('hipoteca', 'https://finantool.ai.studio');
  assert.equal(crumb.itemListElement.length, 2);
  assert.equal(
    crumb.itemListElement[1].item,
    'https://finantool.ai.studio/calculadora-hipoteca'
  );

  const xml = buildSitemapXml('https://finantool.ai.studio', '2026-12-23');
  assert.ok(xml.includes('<loc>https://finantool.ai.studio/</loc>'));
  assert.ok(xml.includes('<loc>https://finantool.ai.studio/calculadora-hipoteca</loc>'));
  assert.ok(xml.includes('<loc>https://finantool.ai.studio/gastos-compra-vivienda</loc>'));
  assert.ok(xml.includes('<loc>https://finantool.ai.studio/simulador-ahorro-vivienda</loc>'));
  assert.ok(xml.includes('<loc>https://finantool.ai.studio/analisis-financiero</loc>'));
  assert.ok(xml.includes('<loc>https://finantool.ai.studio/asistente-ia</loc>'));
  assert.ok(xml.includes('<loc>https://finantool.ai.studio/informes</loc>'));
  assert.ok(xml.includes('<loc>https://finantool.ai.studio/planes-y-precios</loc>'));
  assert.ok(xml.includes('<loc>https://finantool.ai.studio/homebuyer-kit</loc>'));
  assert.ok(xml.includes('<loc>https://finantool.ai.studio/aviso-legal</loc>'));
});

test('injectRouteSeoIntoHtml rewrites title, description, canonical, and OG tags safely', () => {
  const baseHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
  const rendered = injectRouteSeoIntoHtml(baseHtml, 'gastos', 'https://finantool.ai.studio');

  assert.ok(rendered.includes(`<title>${ROUTE_SEO_META.gastos.title}</title>`));
  assert.ok(rendered.includes(`content="${ROUTE_SEO_META.gastos.description}"`));
  assert.ok(
    rendered.includes(
      `<link rel="canonical" href="${getCanonicalUrlForRoute('gastos', 'https://finantool.ai.studio')}" />`
    )
  );
  assert.ok(
    rendered.includes(
      `<meta property="og:url" content="https://finantool.ai.studio${getPathForRoute('gastos')}" />`
    )
  );
});

test('Express production server serves robots.txt, multi-route sitemap.xml, and per-route SEO HTML', async () => {
  const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'finantool-seo-dist-'));
  const baseHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
  fs.writeFileSync(path.join(tmpDist, 'index.html'), baseHtml, 'utf-8');

  const { httpServer } = await createApp({
    production: true,
    distDir: tmpDist,
  });

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address();
  assert.ok(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    const robotsTxt = await robotsRes.text();
    assert.ok(robotsTxt.includes('Disallow: /api/'));
    assert.ok(robotsTxt.includes('Disallow: /auth/'));
    assert.ok(robotsTxt.includes('Sitemap:'));

    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    const sitemapXml = await sitemapRes.text();
    assert.ok(sitemapXml.includes('/calculadora-hipoteca'));
    assert.ok(sitemapXml.includes('/gastos-compra-vivienda'));
    assert.ok(sitemapXml.includes('/aviso-legal'));

    const hipotecaRes = await fetch(`${baseUrl}/calculadora-hipoteca`);
    assert.equal(hipotecaRes.status, 200);
    const hipotecaHtml = await hipotecaRes.text();
    assert.ok(hipotecaHtml.includes(ROUTE_SEO_META.hipoteca.title));
    assert.ok(hipotecaHtml.includes('/calculadora-hipoteca'));

    const authActionRes = await fetch(`${baseUrl}/auth/action?mode=verifyEmail&oobCode=fake`);
    assert.equal(authActionRes.status, 200);
    assert.equal(authActionRes.headers.get('cache-control'), 'no-store');
    assert.equal(authActionRes.headers.get('x-robots-tag'), 'noindex, nofollow');
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    fs.rmSync(tmpDist, { recursive: true, force: true });
  }
});

test('Financial calculators handle edge cases cleanly without NaN or Infinity', () => {
  // 0% interest rate mortgage
  const zeroRate = calculateMortgageAffordability({
    monthlyNetIncome: 3000,
    existingMonthlyDebt: 0,
    availableSavings: 80000,
    propertyPrice: 240000,
    annualInterestRate: 0,
    durationYears: 20,
    financingPercentage: 80,
    maxDtiRatio: 35,
    estimatedExpenseRate: 10,
  });
  assert.equal(zeroRate.isValid, true);
  assert.equal(Math.round(zeroRate.monthlyPayment), 800); // 192,000 / 240 months = 800 €/mes
  assert.equal(zeroRate.totalInterestPaid, 0);

  // Zero income validation error
  const invalidIncome = calculateMortgageAffordability({
    monthlyNetIncome: 0,
    existingMonthlyDebt: 0,
    availableSavings: 50000,
    propertyPrice: 200000,
    annualInterestRate: 3,
    durationYears: 30,
    financingPercentage: 80,
    maxDtiRatio: 35,
    estimatedExpenseRate: 10,
  });
  assert.equal(invalidIncome.isValid, false);
  assert.ok(invalidIncome.validationErrors.length > 0);

  // Canarias new-build costs calculation
  const canariasNew = calculatePurchaseCosts({
    propertyPrice: 250000,
    community: 'Canarias',
    propertyType: 'new',
    itpRatePercent: 6.5,
    ivaRatePercent: 7,
    ajdRatePercent: 0.75,
    notaryFee: 900,
    registryFee: 600,
    appraisalFee: 400,
    agencyFee: 450,
    otherFees: 150,
  });
  assert.equal(canariasNew.isValid, true);
  assert.equal(canariasNew.primaryTaxAmount, 17500);
  assert.equal(canariasNew.secondaryTaxAmount, 1875);
  assert.equal(canariasNew.totalPurchaseCosts, 21875);

  // Already reached savings target
  const alreadyReached = calculateSavingsSimulation({
    currentSavings: 75000,
    monthlySavings: 800,
    annualInterestRate: 2.5,
    targetAmount: 70000,
    targetDate: '2029-01',
  });
  assert.equal(alreadyReached.isValid, true);
  assert.equal(alreadyReached.targetAlreadyReached, true);
  assert.equal(alreadyReached.monthsToTarget, 0);

  // Unreachable savings target (0 contribution, 0% rate, below target)
  const unreachable = calculateSavingsSimulation({
    currentSavings: 10000,
    monthlySavings: 0,
    annualInterestRate: 0,
    targetAmount: 60000,
    targetDate: '2029-01',
  });
  assert.equal(unreachable.isValid, true);
  assert.equal(unreachable.isReachable, false);
  assert.equal(unreachable.monthsToTarget, null);
});
