# Configuración de Política TTL en Firestore (FinanTool Android Staging)

> **Estado**: Documentado únicamente. **NO activado en Cloud / Firebase.**

## 1. Colección y campo objetivo (`aiRequests`)

- **Ruta de documento**: `users/{uid}/aiRequests/{requestId}`
- **Collection Group ID**: `aiRequests`
- **Campo TTL**: `expiresAt`
- **Tipo de dato en código (`src/server/ai/aiStore.ts`)**: `firebase-admin/firestore` `Timestamp` (`Timestamp.fromMillis(input.nowMs + AI_REQUEST_RECORD_RETENTION_MS)`)
- **Retención actual configurada en servidor**: `7 días` (`7 * 24 * 60 * 60 * 1000` ms)
- **Compatibilidad con Firestore TTL**: **Compatible**. Firestore exige que el campo TTL sea de tipo `Timestamp` (`Date and time`). El campo numérico auxiliar `expiresAtMs` se utiliza exclusivamente como candado transaccional de 90 segundos (`AI_RESERVATION_TTL_MS`) para recuperación de workers caídos y no interfiere con la política TTL.
- **Preservación en actualizaciones**: `confirmQuota()` y `releaseQuota()` usan `tx.set(reqRef, { ... }, { merge: true })`, por lo que `expiresAt` se conserva intacto tras completar o liberar la reserva.
- **Degradación segura**: Las cuotas diarias se contabilizan en `users/{uid}/aiUsage/{dateKey}` (no dependen del borrado por TTL), y Firestore ejecuta la purga TTL de forma asíncrona (habitualmente en < 24–72 h tras expirar).

*(Nota adicional: en despliegues con Stripe activo, la colección de idempotencia `stripeEvents/{eventId}` también escribe `expiresAt` como `Timestamp` a +30 días y admite la misma política TTL sobre el collection group `stripeEvents`.)*

## 2. Comando de activación manual para Staging (cuando se autorice)

```bash
gcloud firestore fields ttls update expiresAt \
  --collection-group=aiRequests \
  --enable-ttl \
  --project=gen-lang-client-0722426543 \
  --database=ai-studio-android-finantoo-673fe35e-26bf-43c0-8237-42e2cb4ed006
```

Verificación posterior del estado de la política TTL:

```bash
gcloud firestore fields ttls list \
  --project=gen-lang-client-0722426543 \
  --database=ai-studio-android-finantoo-673fe35e-26bf-43c0-8237-42e2cb4ed006
```

## 3. Alternativa desde Firebase Console

1. Abrir proyecto `gen-lang-client-0722426543` -> **Firestore Database**.
2. Seleccionar la base `ai-studio-android-finantoo-673fe35e-26bf-43c0-8237-42e2cb4ed006`.
3. Ir a la pestaña **Time-to-live (TTL)** -> **Create policy**.
4. **Collection group**: `aiRequests` · **Timestamp field**: `expiresAt`.
