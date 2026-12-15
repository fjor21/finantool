import type { NextFunction, Request, Response } from 'express';
import {
  verifyFirebaseIdToken,
  type VerifiedFirebaseUser,
} from './firebaseAdmin.ts';

export interface AuthenticatedRequest extends Request {
  auth?: VerifiedFirebaseUser;
}

export type VerifyIdTokenFn = (
  idToken: string
) => Promise<VerifiedFirebaseUser>;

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
