import 'dotenv/config';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createAccountRouter,
  type AccountRouterDeps,
} from './src/server/accountRoutes.ts';
import {
  createStripeRouter,
  type StripeRouterDeps,
} from './src/server/stripeRoutes.ts';
import {
  createStripeWebhookRouter,
  type StripeWebhookDeps,
} from './src/server/stripeWebhook.ts';
import {
  createComparatorRouter,
  createKitRouter,
  type ComparatorRouterDeps,
  type KitRouterDeps,
} from './src/server/commercialFeatureRoutes.ts';
import {
  createPurchasePlanRouter,
  type PurchasePlanRouterDeps,
} from './src/server/purchasePlanRoutes.ts';
import {
  createAssistantRouter,
  type AssistantRouterDeps,
} from './src/server/ai/assistantRoutes.ts';
import {
  createGooglePlayRouter,
  type GooglePlayRouterDeps,
} from './src/server/googlePlayRoutes.ts';
import {
  buildSitemapXml,
  injectRouteSeoIntoHtml,
  resolveRouteFromPathname,
} from './src/utils/seo.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ServerOptions {
  production?: boolean;
  distDir?: string;
  accountDeps?: AccountRouterDeps;
  stripeDeps?: StripeRouterDeps;
  stripeWebhookDeps?: StripeWebhookDeps;
  kitDeps?: KitRouterDeps;
  comparatorDeps?: ComparatorRouterDeps;
  purchasePlanDeps?: PurchasePlanRouterDeps;
  assistantDeps?: AssistantRouterDeps;
  googlePlayDeps?: GooglePlayRouterDeps;
}

export function resolvePort(rawPort = process.env.PORT): number {
  const parsed = Number(rawPort);
  if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) {
    return parsed;
  }
  return 3000;
}

export function resolveIsProduction(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return true;
  }
  if (
    process.env.npm_lifecycle_event === 'start' &&
    process.env.NODE_ENV !== 'development'
  ) {
    return true;
  }
  return false;
}

export async function createApp(
  options: ServerOptions = {}
): Promise<{ app: Express; httpServer: http.Server; isProduction: boolean }> {
  const isProduction = options.production ?? resolveIsProduction();
  const environmentLabel = isProduction
    ? 'production'
    : process.env.NODE_ENV || 'development';
  const distDir = options.distDir ?? path.resolve(__dirname, 'dist');

  const app = express();
  const httpServer = http.createServer(app);

  // Cloud Run / reverse-proxy awareness
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // --- API routes (always mounted BEFORE Vite/static & SPA fallback) ---
  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      environment: environmentLabel,
    });
  });

  app.use('/api/account', createAccountRouter(options.accountDeps));

  // Stripe webhook MUST stay mounted before any express.json() middleware
  app.use(
    '/api/stripe/webhook',
    createStripeWebhookRouter(options.stripeWebhookDeps)
  );
  app.use('/api/stripe', createStripeRouter(options.stripeDeps));
  app.use('/api/kit', createKitRouter(options.kitDeps));
  app.use('/api/comparator', createComparatorRouter(options.comparatorDeps));
  app.use('/api/purchase-plan', createPurchasePlanRouter(options.purchasePlanDeps));
  app.use('/api/v1/assistant', createAssistantRouter(options.assistantDeps));
  app.use('/api/v1/billing', createGooglePlayRouter(options.googlePlayDeps));

  // Ensure unmatched /api/* routes return JSON 404 instead of falling back to index.html
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({
      error: 'Endpoint de API no encontrado.',
    });
  });

  const resolvePublicOrigin = (req: Request): string => {
    const rawAppUrl = (process.env.APP_URL || '').trim();
    if (rawAppUrl) {
      try {
        const parsed = new URL(rawAppUrl);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          return parsed.origin;
        }
      } catch {
        // Fallback to request host below
      }
    }
    const rawHost = (req.get('host') || '').trim();
    const safeHost = /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawHost)
      ? rawHost
      : 'localhost:3000';
    const proto = req.protocol === 'https' ? 'https' : 'http';
    return `${proto}://${safeHost}`;
  };

  app.get('/robots.txt', (req: Request, res: Response) => {
    const origin = resolvePublicOrigin(req);
    res
      .status(200)
      .type('text/plain; charset=utf-8')
      .send(
        `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /auth/\nSitemap: ${origin}/sitemap.xml\n`
      );
  });

  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const origin = resolvePublicOrigin(req)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    const xml = buildSitemapXml(origin);
    res.status(200).type('application/xml; charset=utf-8').send(xml);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const indexHtmlPath = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexHtmlPath)) {
      throw new Error(
        `No se encontró el bundle de producción en "${indexHtmlPath}". Ejecuta "npm run build" antes de iniciar en producción.`
      );
    }

    const baseIndexHtml = fs.readFileSync(indexHtmlPath, 'utf-8');

    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
      })
    );

    // SPA fallback for clean SEO paths and legacy hash routes (never intercepts /api/*)
    app.get('*', (req: Request, res: Response) => {
      if (req.path === '/auth/action') {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        res.status(200).type('text/html; charset=utf-8').send(baseIndexHtml);
        return;
      }

      const origin = resolvePublicOrigin(req);
      const matchedRoute = resolveRouteFromPathname(req.path) ?? 'inicio';
      const localizedHtml = injectRouteSeoIntoHtml(
        baseIndexHtml,
        matchedRoute,
        origin
      );
      res.status(200).type('text/html; charset=utf-8').send(localizedHtml);
    });
  }

  // Global error handler (log req.path only so query secrets like oobCode are never logged)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const message =
      err instanceof Error ? err.message : 'Error interno del servidor';
    console.error(`[FinanTool Server Error] ${req.method} ${req.path}:`, message);
    if (res.headersSent) {
      return;
    }
    if (req.path.startsWith('/api/')) {
      res.status(500).json({ error: 'Error interno del servidor.' });
      return;
    }
    res.status(500).send('Error interno del servidor.');
  });

  return { app, httpServer, isProduction };
}

export async function startServer(): Promise<http.Server> {
  const port = resolvePort();
  const host = '0.0.0.0';

  const { httpServer, isProduction } = await createApp();

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => {
      httpServer.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      httpServer.off('error', onError);
      resolve();
    };
    httpServer.once('error', onError);
    httpServer.once('listening', onListening);
    httpServer.listen(port, host);
  });

  console.log(
    `FinanTool server escuchando en http://${host}:${port} (${
      isProduction ? 'production' : 'development'
    })`
  );

  const shutdown = (signal: string) => {
    console.log(`Recibida señal ${signal}, cerrando servidor...`);
    httpServer.close(() => {
      process.exit(0);
    });
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  return httpServer;
}

const isDirectEntry =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === __filename;

if (isDirectEntry) {
  startServer().catch((err) => {
    console.error('Error crítico al arrancar el servidor de FinanTool:', err);
    process.exit(1);
  });
}
