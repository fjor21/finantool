import express, { type Request, type Response, type Router } from 'express';
import {
  createFirebaseAuthMiddleware,
  type AuthenticatedRequest,
  type VerifyIdTokenFn,
} from './authMiddleware.ts';
import {
  classifyFirestoreServerError,
  readUserEntitlementsFromFirestore,
  type ServerAccountEntitlements,
} from './firebaseAdmin.ts';

export interface AccountRouterDeps {
  verifyToken?: VerifyIdTokenFn;
  readEntitlements?: (uid: string) => Promise<ServerAccountEntitlements>;
}

export function createAccountRouter(deps: AccountRouterDeps = {}): Router {
  const router = express.Router();
  const authMiddleware = createFirebaseAuthMiddleware(deps.verifyToken);
  const readEntitlements =
    deps.readEntitlements ?? readUserEntitlementsFromFirestore;

  router.get(
    '/entitlements',
    authMiddleware,
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const verifiedUid = req.auth?.uid;
      if (!verifiedUid) {
        res.status(401).json({
          error: 'No se pudo verificar la identidad del usuario.',
          code: 'AUTH_REQUIRED',
        });
        return;
      }

      // Strictly use verifiedUid from the Firebase ID token; ignore any query/header uid.
      res.setHeader('Cache-Control', 'no-store');
      try {
        const result = await readEntitlements(verifiedUid);
        res.status(200).json({
          ...result,
          emailVerified: req.auth?.emailVerified === true,
        });
      } catch (error) {
        const classified = classifyFirestoreServerError(error);
        if (classified.isPermissionOrAdcError) {
          console.warn(
            `[FinanTool Server Auth] Lectura Firestore rechazada para uid=${verifiedUid} (${classified.code}).`
          );
          res.status(503).json({
            error:
              'El backend no dispone todavía de permisos IAM sobre Firestore para leer los permisos de la cuenta.',
            code: classified.code,
          });
          return;
        }

        console.error(
          `[FinanTool Server Auth] Error leyendo entitlements para uid=${verifiedUid}:`,
          classified.code
        );
        res.status(500).json({
          error: 'No se pudieron consultar los permisos de la cuenta.',
          code: 'ENTITLEMENTS_READ_FAILED',
        });
      }
    }
  );

  router.all('/entitlements', (_req: Request, res: Response) => {
    res.status(405).json({
      error:
        'Operación no permitida. Los permisos comerciales solo se actualizan desde el servidor.',
      code: 'METHOD_NOT_ALLOWED',
    });
  });

  return router;
}
