import type { NextFunction, Request, Response } from 'express';
import {
  verifyFirebaseAppCheckToken,
  verifyFirebaseIdToken,
  type VerifiedAppCheckClaims,
  type VerifiedFirebaseUser,
} from './firebaseAdmin.ts';

export interface AuthenticatedRequest extends Request {
  auth?: VerifiedFirebaseUser;
}

export type VerifyIdTokenFn = (
  idToken: string
) => Promise<VerifiedFirebaseUser>;

export type VerifyAppCheckTokenFn = (
  appCheckToken: string
) => Promise<VerifiedAppCheckClaims>;

export interface AppCheckRuntimeConfig {
  appCheckEnforced: boolean;
  allowedAppCheckAppIds: string[];
}

export function resolveAppCheckConfig(
  env: NodeJS.ProcessEnv = process.env
): AppCheckRuntimeConfig {
  const rawAppCheckEnforced = (env.FIREBASE_APP_CHECK_ENFORCED || 'true')
    .trim()
    .toLowerCase();
  const appCheckEnforced =
    rawAppCheckEnforced !== 'false' &&
    rawAppCheckEnforced !== '0' &&
    rawAppCheckEnforced !== 'off';

  const allowedAppCheckAppIds = Array.from(
    new Set(
      [
        ...(env.FIREBASE_APP_CHECK_ALLOWED_APP_IDS || '').split(','),
        ...(env.ANDROID_APP_ID || '').split(','),
      ]
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );

  return {
    appCheckEnforced,
    allowedAppCheckAppIds,
  };
}

export function createAppCheckMiddleware(
  verifyAppCheckFn: VerifyAppCheckTokenFn = verifyFirebaseAppCheckToken,
  getConfig: () => AppCheckRuntimeConfig = () => resolveAppCheckConfig()
) {
  return async function appCheckMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const config = getConfig();
    if (!config.appCheckEnforced) {
      next();
      return;
    }

    const rawHeader = req.headers['x-firebase-appcheck'];
    const token = typeof rawHeader === 'string' ? rawHeader.trim() : '';

    if (!token) {
      res.status(401).json({
        error: 'Verificación de integridad Firebase App Check requerida.',
        code: 'APP_CHECK_MISSING',
      });
      return;
    }

    try {
      const claims = await verifyAppCheckFn(token);
      if (!claims || !claims.appId) {
        res.status(401).json({
          error: 'Token de Firebase App Check no válido.',
          code: 'APP_CHECK_INVALID',
        });
        return;
      }

      if (claims.alreadyConsumed) {
        res.status(401).json({
          error: 'El token de Firebase App Check ya fue consumido.',
          code: 'APP_CHECK_INVALID',
        });
        return;
      }

      if (
        config.allowedAppCheckAppIds.length > 0 &&
        !config.allowedAppCheckAppIds.includes(claims.appId)
      ) {
        res.status(403).json({
          error: 'Aplicación cliente no autorizada por App Check.',
          code: 'APP_CHECK_APP_FORBIDDEN',
        });
        return;
      }

      next();
    } catch (error) {
      const errCode =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (
        errCode === 'app-check/app-check-token-expired' ||
        errCode === 'app-check-token-expired'
      ) {
        res.status(401).json({
          error: 'El token de Firebase App Check ha expirado. Solicita uno nuevo.',
          code: 'APP_CHECK_EXPIRED',
        });
        return;
      }

      res.status(401).json({
        error: 'Token de Firebase App Check inválido o expirado.',
        code: 'APP_CHECK_INVALID',
      });
    }
  };
}

export function extractBearerToken(
  authorizationHeader: string | undefined
): string | null {
  if (!authorizationHeader || typeof authorizationHeader !== 'string') {
    return null;
  }
  const match = authorizationHeader.match(/^Bearer\s+([^\s]+)$/i);
  if (!match || !match[1]) {
    return null;
  }
  return match[1].trim();
}

export function createFirebaseAuthMiddleware(
  verifyTokenFn: VerifyIdTokenFn = verifyFirebaseIdToken
) {
  return async function firebaseAuthMiddleware(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({
        error: 'Autenticación requerida. Incluye un token Bearer válido.',
        code: 'AUTH_TOKEN_MISSING',
      });
      return;
    }

    try {
      const verifiedUser = await verifyTokenFn(token);
      if (!verifiedUser || !verifiedUser.uid) {
        res.status(401).json({
          error: 'Token de autenticación no válido.',
          code: 'AUTH_TOKEN_INVALID',
        });
        return;
      }

      req.auth = verifiedUser;
      next();
    } catch {
      res.status(401).json({
        error: 'Sesión no válida o expirada. Vuelve a iniciar sesión.',
        code: 'AUTH_TOKEN_INVALID',
      });
    }
  };
}

export const requireFirebaseAuth = createFirebaseAuthMiddleware();

export function requireEmailVerified(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('Cache-Control', 'no-store');

  if (!req.auth?.uid) {
    res.status(401).json({
      error: 'Autenticación requerida.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }

  if (req.auth.emailVerified !== true) {
    res.status(403).json({
      error:
        'Debes verificar tu correo electrónico antes de iniciar un pago o gestionar tu suscripción.',
      code: 'EMAIL_NOT_VERIFIED',
    });
    return;
  }

  next();
}
