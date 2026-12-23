import assert from 'node:assert/strict';
import express from 'express';
import { type AddressInfo } from 'node:net';
import { createKitRouter } from './commercialFeatureRoutes.ts';
import { type ServerAccountEntitlements } from './firebaseAdmin.ts';
import {
  KIT_DOCUMENT_LEGAL_NOTICE,
  type KitDocumentAnalyzeFn,
} from './kitDocumentAnalyzer.ts';

function makeAccount(
  uid: string,
  plan: 'free' | 'premium',
  hasKit: boolean
): ServerAccountEntitlements {
  const isPremium = plan === 'premium';
  return {
    uid,
    plan,
    planTier: isPremium ? 'PREMIUM' : 'FREE',
    dailyAiLimit: isPremium ? 50 : 3,
    subscriptionStatus: isPremium ? 'active' : 'none',
    hasPurchasedKit: hasKit,
    hasBillingCustomer: isPremium || hasKit,
    cancelAtPeriodEnd: false,
    currentPeriodEnd: null,
    entitlements: {
      propertyComparator: isPremium,
      csvExport: isPremium,
      scenarioHistory: isPremium,
      homebuyerKit: hasKit,
    },
    source: 'firestore_server',
  };
}

const mockAnalyzer: KitDocumentAnalyzeFn = async (input) => ({
  documentType: input.documentTypeHint ?? 'contrato_arras',
  documentTypeLabel: 'Contrato de Arras / Reserva',
  documentSummary: 'Contrato de arras penitenciales con señal de 25.000 EUR.',
  extractedFacts: [
    {
      label: 'Importe señal',
      value: '25.000 EUR',
      evidence: 'Entrega en concepto de arras penitenciales de 25.000 euros',
    },
  ],
  keyClauses: [
    {
      title: 'Arras penitenciales (art. 1454 CC)',
      plainExplanation:
        'Si el comprador desiste pierde la señal; si desiste el vendedor devuelve el doble.',
    },
  ],
  reviewChecklist: ['Confirmar plazo de escritura y cláusula de financiación'],
  missingOrUnclear: ['No se menciona condición suspensiva por denegación de hipoteca'],
  legalBoundaryNotice: KIT_DOCUMENT_LEGAL_NOTICE,
  analyzedAt: '2026-12-23T10:00:00.000Z',
});

async function runTests() {
  const accounts: Record<string, ServerAccountEntitlements> = {
    uid_free: makeAccount('uid_free', 'free', false),
    uid_premium_no_kit: makeAccount('uid_premium_no_kit', 'premium', false),
    uid_kit_owner: makeAccount('uid_kit_owner', 'free', true),
    uid_unverified: makeAccount('uid_unverified', 'free', true),
  };

  let fakeNow = Date.parse('2026-12-23T10:00:00.000Z');
  const app = express();
  app.use(
    '/api/kit',
    createKitRouter({
      verifyToken: async (token) => {
        if (token === 'tok_free') {
          return { uid: 'uid_free', email: 'free@test.com', emailVerified: true };
        }
        if (token === 'tok_premium') {
          return {
            uid: 'uid_premium_no_kit',
            email: 'prem@test.com',
            emailVerified: true,
          };
        }
        if (token === 'tok_kit') {
          return { uid: 'uid_kit_owner', email: 'kit@test.com', emailVerified: true };
        }
        if (token === 'tok_unverified') {
          return {
            uid: 'uid_unverified',
            email: 'unv@test.com',
            emailVerified: false,
          };
        }
        throw new Error('Invalid token');
      },
      readEntitlements: async (uid) => accounts[uid],
      analyzeDocumentFn: mockAnalyzer,
      documentDailyLimit: 2,
      nowMs: () => fakeNow,
    })
  );

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Unauthenticated -> 401
    {
      const res = await fetch(`${baseUrl}/api/kit/analyze-document`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ consentAccepted: true, pastedText: 'Contrato' }),
      });
      assert.equal(res.status, 401);
    }

    // 2. Unverified email -> 403
    {
      const res = await fetch(`${baseUrl}/api/kit/analyze-document`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok_unverified',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ consentAccepted: true, pastedText: 'Contrato' }),
      });
      assert.equal(res.status, 403);
    }

    // 3. Free user -> 403 KIT_PURCHASE_REQUIRED
    {
      const res = await fetch(`${baseUrl}/api/kit/analyze-document`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok_free',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ consentAccepted: true, pastedText: 'Contrato' }),
      });
      assert.equal(res.status, 403);
      const body = (await res.json()) as { code: string };
      assert.equal(body.code, 'KIT_PURCHASE_REQUIRED');
    }

    // 4. Premium user WITHOUT Kit -> 403 KIT_PURCHASE_REQUIRED (strict independence)
    {
      const res = await fetch(`${baseUrl}/api/kit/analyze-document`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok_premium',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ consentAccepted: true, pastedText: 'Contrato' }),
      });
      assert.equal(res.status, 403);
      const body = (await res.json()) as { code: string };
      assert.equal(body.code, 'KIT_PURCHASE_REQUIRED');
    }

    // 5. Missing explicit consent -> 403 KIT_DOCUMENT_CONSENT_REQUIRED
    {
      const res = await fetch(`${baseUrl}/api/kit/analyze-document`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok_kit',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ consentAccepted: false, pastedText: 'Contrato' }),
      });
      assert.equal(res.status, 403);
      const body = (await res.json()) as { code: string };
      assert.equal(body.code, 'KIT_DOCUMENT_CONSENT_REQUIRED');
    }

    // 6. Unsupported MIME type -> 400 INVALID_DOCUMENT_MIME
    {
      const res = await fetch(`${baseUrl}/api/kit/analyze-document`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok_kit',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          consentAccepted: true,
          mimeType: 'application/x-msdownload',
          fileBase64: Buffer.from('MZfakebinary').toString('base64'),
        }),
      });
      assert.equal(res.status, 400);
      const body = (await res.json()) as { code: string };
      assert.equal(body.code, 'INVALID_DOCUMENT_MIME');
    }

    // 7. Empty input -> 400 EMPTY_DOCUMENT_INPUT
    {
      const res = await fetch(`${baseUrl}/api/kit/analyze-document`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok_kit',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ consentAccepted: true }),
      });
      assert.equal(res.status, 400);
      const body = (await res.json()) as { code: string };
      assert.equal(body.code, 'EMPTY_DOCUMENT_INPUT');
    }

    // 8. Valid pasted text -> 200 structured analysis + quota tracking
    {
      const res = await fetch(`${baseUrl}/api/kit/analyze-document`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok_kit',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          consentAccepted: true,
          documentTypeHint: 'contrato_arras',
          pastedText:
            'Contrato de arras penitenciales por importe de 25.000 euros sobre vivienda en Madrid.',
        }),
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        analysis: { extractedFacts: unknown[]; legalBoundaryNotice: string };
        quota: { usedToday: number; remainingToday: number };
      };
      assert.equal(body.analysis.extractedFacts.length, 1);
      assert.ok(body.analysis.legalBoundaryNotice.includes('asesoramiento jurídico'));
      assert.equal(body.quota.usedToday, 1);
      assert.equal(body.quota.remainingToday, 1);
    }

    // 9. Valid PDF upload (advance 70s so rate limit does not trigger) -> 200
    {
      fakeNow += 70_000;
      const res = await fetch(`${baseUrl}/api/kit/analyze-document`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok_kit',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          consentAccepted: true,
          documentTypeHint: 'nota_simple',
          fileName: 'nota-simple.pdf',
          mimeType: 'application/pdf',
          fileBase64: Buffer.from('%PDF-1.4 sample content').toString('base64'),
        }),
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        quota: { usedToday: number; remainingToday: number };
      };
      assert.equal(body.quota.usedToday, 2);
      assert.equal(body.quota.remainingToday, 0);
    }

    // 10. Third request same day -> 429 KIT_DOCUMENT_QUOTA_EXCEEDED
    {
      fakeNow += 70_000;
      const res = await fetch(`${baseUrl}/api/kit/analyze-document`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok_kit',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          consentAccepted: true,
          pastedText: 'Otro documento el mismo día',
        }),
      });
      assert.equal(res.status, 429);
      const body = (await res.json()) as { code: string };
      assert.equal(body.code, 'KIT_DOCUMENT_QUOTA_EXCEEDED');
    }

    console.log('kitDocumentAnalyzer.test.ts: ALL 10 TESTS PASSED');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
