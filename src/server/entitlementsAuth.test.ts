import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import {
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  classifyFirestoreServerError,
  getAdminAuth,
  getAdminDb,
  getFirebaseAdminApp,
  readUserEntitlementsFromFirestore,
  resolveServerEntitlementsFromUserData,
  verifyFirebaseIdToken,
} from './firebaseAdmin.ts';
import { extractBearerToken } from './authMiddleware.ts';
import { createApp } from '../../server.ts';

async function httpRequest(
  baseUrl: string,
  method: string,
  urlPath: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
  });
  const text = await res.text();
  return {
    status: res.status,
    body: JSON.parse(text) as Record<string, unknown>,
  };
}

async function run() {
  // 1. Explicit Project ID and Firestore Database ID assertions
  assert.equal(FIREBASE_PROJECT_ID, 'canvas-smile-8vg3r');
  assert.equal(
    FIRESTORE_DATABASE_ID,
    'ai-studio-finantool-ed3fd040-1212-4181-9736-de5c621d3534'
  );

  // Singleton initialization & explicit DB binding
  const app1 = getFirebaseAdminApp();
  const app2 = getFirebaseAdminApp();
  assert.equal(app1, app2);
  assert.equal(app1.options.projectId, 'canvas-smile-8vg3r');

  const auth = getAdminAuth();
  assert.equal(auth.app, app1);

  const db = getAdminDb();
  assert.equal(getAdminDb(), db);
  assert.equal(db.databaseId, FIRESTORE_DATABASE_ID);

  // 2. Bearer extraction & real verifyIdToken rejection on forged token
  assert.equal(extractBearerToken(undefined), null);
  assert.equal(extractBearerToken('Basic abc123'), null);
  assert.equal(extractBearerToken('Bearer   '), null);
  assert.equal(extractBearerToken('Bearer my.jwt.token'), 'my.jwt.token');

  await assert.rejects(async () => {
    await verifyFirebaseIdToken('forged.invalid.jwt');
  });

  // 3. Server entitlement normalization (including canceled / past_due / kit states)
  const freeEnt = resolveServerEntitlementsFromUserData('u_free', undefined);
  assert.equal(freeEnt.plan, 'free');
  assert.equal(freeEnt.hasPurchasedKit, false);
  assert.equal(freeEnt.entitlements.propertyComparator, false);
  assert.equal(freeEnt.entitlements.homebuyerKit, false);

  const activePrem = resolveServerEntitlementsFromUserData('u_prem', {
    plan: 'premium',
    subscriptionStatus: 'active',
    hasPurchasedKit: false,
  });
  assert.equal(activePrem.plan, 'premium');
  assert.equal(activePrem.entitlements.propertyComparator, true);
  assert.equal(activePrem.entitlements.csvExport, true);
  assert.equal(activePrem.entitlements.scenarioHistory, true);
  assert.equal(activePrem.entitlements.homebuyerKit, false);

  const canceledPrem = resolveServerEntitlementsFromUserData('u_canc', {
    plan: 'premium',
    subscriptionStatus: 'canceled',
    hasPurchasedKit: false,
  });
  assert.equal(canceledPrem.plan, 'free');
  assert.equal(canceledPrem.entitlements.propertyComparator, false);

  const pastDuePrem = resolveServerEntitlementsFromUserData('u_past', {
    plan: 'premium',
    subscriptionStatus: 'past_due',
    hasPurchasedKit: true,
  });
  assert.equal(pastDuePrem.plan, 'free');
  assert.equal(pastDuePrem.entitlements.propertyComparator, false);
  assert.equal(pastDuePrem.entitlements.homebuyerKit, true);

  // 4. End-to-end Express server route tests (auth, isolation, permission errors, method lock)
  const readLog: string[] = [];
  let simulatePermissionError = false;

  const { app } = await createApp({
    production: true,
    distDir: path.resolve(process.cwd(), 'dist'),
    accountDeps: {
      verifyToken: async (token: string) => {
        if (token === 'valid-alice-token') {
          return {
            uid: 'uid_alice',
            email: 'alice@example.es',
            emailVerified: true,
          };
        }
        if (token === 'valid-bob-token') {
          return {
            uid: 'uid_bob',
            email: 'bob@example.es',
            emailVerified: true,
          };
        }
        if (token === 'valid-kit-only-token') {
          return {
            uid: 'uid_kit',
            email: 'kit@example.es',
            emailVerified: true,
          };
        }
        if (token === 'unverified-alice-token') {
          return {
            uid: 'uid_alice',
            email: 'alice@example.es',
            emailVerified: false,
          };
        }
        throw new Error('Invalid or expired Firebase ID token');
      },
      readEntitlements: async (uid: string) => {
        readLog.push(uid);
        if (simulatePermissionError) {
          const err = new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.');
          (err as Error & { code?: number }).code = 7;
          throw err;
        }
        if (uid === 'uid_alice') {
          return resolveServerEntitlementsFromUserData('uid_alice', {
            plan: 'premium',
            subscriptionStatus: 'active',
            hasPurchasedKit: false,
          });
        }
        if (uid === 'uid_kit') {
          return resolveServerEntitlementsFromUserData('uid_kit', {
            plan: 'free',
            subscriptionStatus: 'none',
            hasPurchasedKit: true,
          });
        }
        return resolveServerEntitlementsFromUserData(uid, undefined);
      },
    },
    purchasePlanDeps: {
      verifyToken: async (token: string) => {
        if (token === 'valid-alice-token') {
          return {
            uid: 'uid_alice',
            email: 'alice@example.es',
            emailVerified: true,
          };
        }
        if (token === 'valid-bob-token') {
          return {
            uid: 'uid_bob',
            email: 'bob@example.es',
            emailVerified: true,
          };
        }
        if (token === 'valid-kit-only-token') {
          return {
            uid: 'uid_kit',
            email: 'kit@example.es',
            emailVerified: true,
          };
        }
        if (token === 'unverified-alice-token') {
          return {
            uid: 'uid_alice',
            email: 'alice@example.es',
            emailVerified: false,
          };
        }
        throw new Error('Invalid or expired Firebase ID token');
      },
      readEntitlements: async (uid: string) => {
        if (uid === 'uid_alice') {
          return resolveServerEntitlementsFromUserData('uid_alice', {
            plan: 'premium',
            subscriptionStatus: 'active',
            hasPurchasedKit: false,
          });
        }
        if (uid === 'uid_kit') {
          return resolveServerEntitlementsFromUserData('uid_kit', {
            plan: 'free',
            subscriptionStatus: 'none',
            hasPurchasedKit: true,
          });
        }
        return resolveServerEntitlementsFromUserData(uid, undefined);
      },
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 4a. Unauthenticated requests rejected with 401
    const noAuth = await httpRequest(baseUrl, 'GET', '/api/account/entitlements');
    assert.equal(noAuth.status, 401);
    assert.equal(noAuth.body.code, 'AUTH_TOKEN_MISSING');

    const badScheme = await httpRequest(
      baseUrl,
      'GET',
      '/api/account/entitlements',
      { Authorization: 'Basic dXNlcjpwYXNz' }
    );
    assert.equal(badScheme.status, 401);

    const invalidJwt = await httpRequest(
      baseUrl,
      'GET',
      '/api/account/entitlements',
      { Authorization: 'Bearer forged-token' }
    );
    assert.equal(invalidJwt.status, 401);
    assert.equal(invalidJwt.body.code, 'AUTH_TOKEN_INVALID');

    // 4b. User isolation: Alice passes ?uid=uid_bob & x-user-id: uid_bob -> backend ignores them and ONLY reads uid_alice
    readLog.length = 0;
    const aliceRes = await httpRequest(
      baseUrl,
      'GET',
      '/api/account/entitlements?uid=uid_bob',
      {
        Authorization: 'Bearer valid-alice-token',
        'x-user-id': 'uid_bob',
      }
    );
    assert.equal(aliceRes.status, 200);
    assert.equal(aliceRes.body.uid, 'uid_alice');
    assert.equal(aliceRes.body.plan, 'premium');
    assert.deepEqual(readLog, ['uid_alice']);

    // 4c. Bob cannot see Alice's entitlements
    readLog.length = 0;
    const bobRes = await httpRequest(baseUrl, 'GET', '/api/account/entitlements', {
      Authorization: 'Bearer valid-bob-token',
    });
    assert.equal(bobRes.status, 200);
    assert.equal(bobRes.body.uid, 'uid_bob');
    assert.equal(bobRes.body.plan, 'free');
    assert.deepEqual(readLog, ['uid_bob']);

    // 4d. Client cannot mutate permissions via POST/PATCH/DELETE
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const writeAttempt = await httpRequest(
        baseUrl,
        method,
        '/api/account/entitlements',
        { Authorization: 'Bearer valid-bob-token' }
      );
      assert.equal(writeAttempt.status, 405);
      assert.equal(writeAttempt.body.code, 'METHOD_NOT_ALLOWED');
    }

    // 4e. Firestore PERMISSION_DENIED returns clean 503 without leaking secrets or metadata
    simulatePermissionError = true;
    const permRes = await httpRequest(baseUrl, 'GET', '/api/account/entitlements', {
      Authorization: 'Bearer valid-alice-token',
    });
    assert.equal(permRes.status, 503);
    assert.equal(permRes.body.code, 'FIRESTORE_PERMISSION_DENIED');
    const serialized = JSON.stringify(permRes.body);
    assert.ok(!serialized.includes('metadata.google.internal'));
    assert.ok(!serialized.includes('private_key'));

    // 4f. Mi plan de compra PDF endpoint security (strict verified Premium only)
    simulatePermissionError = false;
    const pdfPayload = JSON.stringify({
      entitlements: { activePlan: 'premium', source: 'stripe_verified' },
      plan: {
        name: 'Plan auditoría',
        targetPropertyPrice: 230000,
        desiredFinancingPercent: '',
      },
      snapshots: [],
    });

    const pdfNoAuth = await fetch(`${baseUrl}/api/purchase-plan/report-pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: pdfPayload,
    });
    assert.equal(pdfNoAuth.status, 401);

    const pdfUnverified = await fetch(`${baseUrl}/api/purchase-plan/report-pdf`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer unverified-alice-token',
        'Content-Type': 'application/json',
      },
      body: pdfPayload,
    });
    assert.equal(pdfUnverified.status, 403);
    const pdfUnverifiedBody = (await pdfUnverified.json()) as { code?: string };
    assert.equal(pdfUnverifiedBody.code, 'EMAIL_NOT_VERIFIED');

    // Free user & Kit-only user cannot generate PDF even with tampered body claims
    for (const token of ['valid-bob-token', 'valid-kit-only-token']) {
      const pdfForbidden = await fetch(`${baseUrl}/api/purchase-plan/report-pdf`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: pdfPayload,
      });
      assert.equal(pdfForbidden.status, 403);
      const body = (await pdfForbidden.json()) as { code?: string };
      assert.equal(body.code, 'PREMIUM_REQUIRED');
    }

    // Verified Premium user gets real PDF bytes
    const pdfAllowed = await fetch(`${baseUrl}/api/purchase-plan/report-pdf`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-alice-token',
        'Content-Type': 'application/json',
      },
      body: pdfPayload,
    });
    assert.equal(pdfAllowed.status, 200);
    assert.equal(pdfAllowed.headers.get('content-type'), 'application/pdf');
    const pdfBytes = new Uint8Array(await pdfAllowed.arrayBuffer());
    const pdfHeader = new TextDecoder().decode(pdfBytes.slice(0, 5));
    assert.equal(pdfHeader, '%PDF-');
    assert.ok(pdfBytes.byteLength > 1000);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // 5. Real preview ADC probe against canvas-smile-8vg3r Firestore (expected PERMISSION_DENIED since shared preview SA is intentionally not granted IAM)
  let previewProbeStatus = 'unexpected-success';
  try {
    await readUserEntitlementsFromFirestore('preview-iam-probe');
  } catch (err) {
    const classified = classifyFirestoreServerError(err);
    previewProbeStatus = classified.code;
    assert.equal(classified.isPermissionOrAdcError, true);
  }

  console.log('ENTITLEMENTS_AUTH_TESTS_PASSED');
  console.log(`ADMIN_PROJECT_ID=${FIREBASE_PROJECT_ID}`);
  console.log(`ADMIN_DATABASE_ID=${FIRESTORE_DATABASE_ID}`);
  console.log(`PREVIEW_ADC_FIRESTORE_EXPECTED_BLOCK=${previewProbeStatus}`);
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('ENTITLEMENTS_AUTH_TESTS_FAILED:', err);
    process.exit(1);
  });
