import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { isValidEntityId } from '@roylux/shared';
import {
  assertUid,
  beginCheckoutCore,
  enforceLabCooldown,
  getCheckoutCore,
  placeOrderCore,
  startNewCheckoutCore,
} from './checkoutCore.js';

if (getApps().length === 0) {
  initializeApp();
}

const db = getFirestore();

const REGION = 'us-central1';

const CALLABLE_OPTS = {
  region: REGION,
  maxInstances: 10,
  cors: true,
} as const;

const LAB_FIXED_SELECTION = {
  lines: [{ productId: 'roylux-hoodie-forest-green', size: 'L', quantity: 1 }],
  deliveryChoice: 'dhaka-sample',
  customerLabel: 'Lab Reviewer (Sample)',
} as const;

export const beginCheckout = onCall(CALLABLE_OPTS, async (request) => {
  const uid = assertUid(request.auth?.uid);
  return beginCheckoutCore(db, uid, 'store', request.data);
});

export const placeOrder = onCall(CALLABLE_OPTS, async (request) => {
  const uid = assertUid(request.auth?.uid);
  return placeOrderCore(db, uid, 'store', request.data);
});

export const getCheckout = onCall(CALLABLE_OPTS, async (request) => {
  const uid = assertUid(request.auth?.uid);
  return getCheckoutCore(db, uid, 'store', request.data);
});

export const startNewCheckout = onCall(CALLABLE_OPTS, async (request) => {
  const uid = assertUid(request.auth?.uid);
  return startNewCheckoutCore(db, uid, 'store', request.data);
});

export const labPrepareCheckout = onCall(CALLABLE_OPTS, async (request) => {
  const uid = assertUid(request.auth?.uid);
  const existing = await getCheckoutCore(db, uid, 'lab', null);
  if (existing.checkout && existing.checkout.status === 'READY') {
    return existing;
  }
  await enforceLabCooldown(db, uid);
  if (existing.checkout && existing.checkout.status === 'CONFIRMED') {
    return startNewCheckoutCore(db, uid, 'lab', {
      previousConfirmedId: existing.checkout.checkoutId,
      ...LAB_FIXED_SELECTION,
    });
  }
  return beginCheckoutCore(db, uid, 'lab', LAB_FIXED_SELECTION);
});

export const labPlaceOrder = onCall(CALLABLE_OPTS, async (request) => {
  const uid = assertUid(request.auth?.uid);
  return placeOrderCore(db, uid, 'lab', request.data);
});

export const labGetCheckout = onCall(CALLABLE_OPTS, async (request) => {
  const uid = assertUid(request.auth?.uid);
  return getCheckoutCore(db, uid, 'lab', request.data);
});

export const labStartNewCheckout = onCall(CALLABLE_OPTS, async (request) => {
  const uid = assertUid(request.auth?.uid);
  const raw = request.data as { previousConfirmedId?: unknown } | undefined;
  if (!raw || !isValidEntityId(raw.previousConfirmedId)) {
    throw new HttpsError('invalid-argument', 'Invalid previousConfirmedId.');
  }
  await enforceLabCooldown(db, uid);
  return startNewCheckoutCore(db, uid, 'lab', {
    previousConfirmedId: raw.previousConfirmedId,
    ...LAB_FIXED_SELECTION,
  });
});

export const labVerifyOrderCount = onCall(CALLABLE_OPTS, async (request) => {
  const uid = assertUid(request.auth?.uid);
  const raw = request.data as { checkoutId?: unknown } | undefined;
  if (!raw || !isValidEntityId(raw.checkoutId)) {
    throw new HttpsError('invalid-argument', 'Invalid checkoutId.');
  }

  const countSnap = await db
    .collection('labOrders')
    .where('uid', '==', uid)
    .where('checkoutId', '==', raw.checkoutId)
    .count()
    .get();

  return {
    checkoutId: raw.checkoutId,
    verifiedCount: countSnap.data().count,
  };
});
