import { createHash, randomBytes } from 'node:crypto';
import {
  CURRENCY,
  DELIVERY_BY_ID,
  ValidationError,
  canonicalQuotePayload,
  isValidEntityId,
  validateBeginCheckoutInput,
  validatePlaceOrderInput,
  validateStartNewCheckoutInput,
  type CheckoutNamespace,
  type CheckoutQuote,
  type CheckoutStateResponse,
  type DeliveryChoiceId,
  type OrderReceipt,
  type PlaceOrderResponse,
  type PricedLine,
} from '@roylux/shared';
import { FieldValue, Timestamp, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

interface CollectionSet {
  owners: string;
  checkouts: string;
  orders: string;
}

function getCollections(namespace: CheckoutNamespace): CollectionSet {
  if (namespace === 'lab') {
    return {
      owners: 'labCheckoutOwners',
      checkouts: 'labCheckouts',
      orders: 'labOrders',
    };
  }
  return {
    owners: 'checkoutOwners',
    checkouts: 'checkouts',
    orders: 'orders',
  };
}

function generateId(prefix: string): string {
  return `${prefix}_${randomBytes(16).toString('base64url')}`;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function buildQuoteData(params: {
  checkoutId: string;
  uid: string;
  namespace: CheckoutNamespace;
  lines: readonly PricedLine[];
  deliveryChoice: DeliveryChoiceId;
  customerLabel: string;
}): CheckoutQuote & { uid: string } {
  const delivery = DELIVERY_BY_ID[params.deliveryChoice];
  let totalQuantity = 0;
  let subtotalMinor = 0;
  for (const line of params.lines) {
    totalQuantity += line.quantity;
    subtotalMinor += line.lineTotalMinor;
  }
  const deliveryFeeMinor = delivery.feeMinor;
  const totalMinor = subtotalMinor + deliveryFeeMinor;
  const version = 1;

  const canonical = canonicalQuotePayload({
    namespace: params.namespace,
    lines: params.lines,
    deliveryChoice: params.deliveryChoice,
    customerLabel: params.customerLabel,
    subtotalMinor,
    deliveryFeeMinor,
    totalMinor,
    currency: CURRENCY,
    version,
  });

  return {
    checkoutId: params.checkoutId,
    uid: params.uid,
    namespace: params.namespace,
    status: 'READY',
    lines: params.lines,
    totalQuantity,
    subtotalMinor,
    deliveryFeeMinor,
    totalMinor,
    currency: CURRENCY,
    deliveryChoice: params.deliveryChoice,
    deliveryLabel: delivery.label,
    customerLabel: params.customerLabel,
    quoteDigest: sha256Hex(canonical),
    version,
  };
}

function stripUidFromQuote(data: Record<string, unknown>): CheckoutQuote {
  return {
    checkoutId: data.checkoutId as string,
    namespace: data.namespace as CheckoutNamespace,
    status: data.status as CheckoutQuote['status'],
    lines: data.lines as PricedLine[],
    totalQuantity: data.totalQuantity as number,
    subtotalMinor: data.subtotalMinor as number,
    deliveryFeeMinor: data.deliveryFeeMinor as number,
    totalMinor: data.totalMinor as number,
    currency: data.currency as typeof CURRENCY,
    deliveryChoice: data.deliveryChoice as DeliveryChoiceId,
    deliveryLabel: data.deliveryLabel as string,
    customerLabel: data.customerLabel as string,
    quoteDigest: data.quoteDigest as string,
    version: data.version as number,
  };
}

function docToReceipt(snap: DocumentSnapshot): OrderReceipt {
  const data = snap.data();
  if (!data) {
    throw new HttpsError('internal', 'Order record missing data.');
  }
  const createdAt = data.createdAt;
  const createdAtIso =
    createdAt instanceof Timestamp
      ? createdAt.toDate().toISOString()
      : new Date().toISOString();

  return {
    orderId: data.orderId as string,
    checkoutId: data.checkoutId as string,
    namespace: data.namespace as CheckoutNamespace,
    lines: data.lines as PricedLine[],
    totalQuantity: data.totalQuantity as number,
    subtotalMinor: data.subtotalMinor as number,
    deliveryFeeMinor: data.deliveryFeeMinor as number,
    totalMinor: data.totalMinor as number,
    currency: data.currency as typeof CURRENCY,
    deliveryChoice: data.deliveryChoice as DeliveryChoiceId,
    deliveryLabel: data.deliveryLabel as string,
    customerLabel: data.customerLabel as string,
    quoteDigest: data.quoteDigest as string,
    createdAtIso,
  };
}

export function assertUid(uid: string | undefined): string {
  if (!uid || !isValidEntityId(uid)) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  return uid;
}

export async function beginCheckoutCore(
  db: Firestore,
  uid: string,
  namespace: CheckoutNamespace,
  rawInput: unknown,
): Promise<CheckoutStateResponse> {
  let parsed;
  try {
    parsed = validateBeginCheckoutInput(rawInput);
  } catch (err) {
    if (err instanceof ValidationError) {
      throw new HttpsError('invalid-argument', err.message);
    }
    throw err;
  }

  const cols = getCollections(namespace);
  const ownerRef = db.collection(cols.owners).doc(uid);

  const candidateId = generateId(namespace === 'lab' ? 'lchk' : 'chk');
  const candidateQuote = buildQuoteData({
    checkoutId: candidateId,
    uid,
    namespace,
    lines: parsed.lines,
    deliveryChoice: parsed.deliveryChoice,
    customerLabel: parsed.customerLabel,
  });

  return db.runTransaction(async (tx) => {
    const ownerSnap = await tx.get(ownerRef);
    const activeCheckoutId = ownerSnap.data()?.activeCheckoutId as string | undefined;

    if (ownerSnap.exists && activeCheckoutId && isValidEntityId(activeCheckoutId)) {
      const currentRef = db.collection(cols.checkouts).doc(activeCheckoutId);
      const currentSnap = await tx.get(currentRef);
      const currentData = currentSnap.data();

      if (currentSnap.exists && currentData && currentData.uid === uid && currentData.namespace === namespace) {
        if (currentData.status === 'CONFIRMED') {
          const orderRef = db.collection(cols.orders).doc(activeCheckoutId);
          const orderSnap = await tx.get(orderRef);
          if (!orderSnap.exists) {
            throw new HttpsError('failed-precondition', 'Checkout confirmed without order record.');
          }
          return {
            checkout: stripUidFromQuote(currentData),
            receipt: docToReceipt(orderSnap),
          };
        }

        if (currentData.status === 'READY') {
          if (currentData.quoteDigest === candidateQuote.quoteDigest) {
            return {
              checkout: stripUidFromQuote(currentData),
              receipt: null,
            };
          }

          if (parsed.expectedCheckoutId && parsed.expectedCheckoutId === activeCheckoutId) {
            tx.update(currentRef, {
              status: 'SUPERSEDED',
              supersededAt: FieldValue.serverTimestamp(),
              supersededBy: candidateId,
            });
            const newRef = db.collection(cols.checkouts).doc(candidateId);
            tx.create(newRef, {
              ...candidateQuote,
              createdAt: FieldValue.serverTimestamp(),
            });
            tx.set(
              ownerRef,
              {
                uid,
                activeCheckoutId: candidateId,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true },
            );
            return {
              checkout: stripUidFromQuote(candidateQuote as unknown as Record<string, unknown>),
              receipt: null,
            };
          }

          // Return existing READY checkout so client can confirm edit or recover.
          return {
            checkout: stripUidFromQuote(currentData),
            receipt: null,
          };
        }
      }
    }

    const newRef = db.collection(cols.checkouts).doc(candidateId);
    tx.create(newRef, {
      ...candidateQuote,
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.set(ownerRef, {
      uid,
      activeCheckoutId: candidateId,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      checkout: stripUidFromQuote(candidateQuote as unknown as Record<string, unknown>),
      receipt: null,
    };
  });
}

export async function placeOrderCore(
  db: Firestore,
  uid: string,
  namespace: CheckoutNamespace,
  rawInput: unknown,
): Promise<PlaceOrderResponse> {
  let parsed;
  try {
    parsed = validatePlaceOrderInput(rawInput);
  } catch (err) {
    if (err instanceof ValidationError) {
      throw new HttpsError('invalid-argument', err.message);
    }
    throw err;
  }

  const cols = getCollections(namespace);
  const checkoutRef = db.collection(cols.checkouts).doc(parsed.checkoutId);
  const orderRef = db.collection(cols.orders).doc(parsed.checkoutId);
  const ownerRef = db.collection(cols.owners).doc(uid);

  const txResult = await db.runTransaction(async (tx) => {
    const [checkoutSnap, orderSnap] = await Promise.all([
      tx.get(checkoutRef),
      tx.get(orderRef),
    ]);

    if (!checkoutSnap.exists) {
      throw new HttpsError('not-found', 'Checkout not found.');
    }

    const checkoutData = checkoutSnap.data()!;
    if (checkoutData.uid !== uid || checkoutData.namespace !== namespace) {
      // Hide other users' data even on replay.
      throw new HttpsError('not-found', 'Checkout not found.');
    }

    if (checkoutData.quoteDigest !== parsed.quoteDigest) {
      throw new HttpsError(
        'failed-precondition',
        'Checkout quote changed. Please review the updated summary.',
      );
    }

    if (orderSnap.exists) {
      const orderData = orderSnap.data()!;
      if (
        orderData.uid !== uid ||
        orderData.checkoutId !== parsed.checkoutId ||
        orderData.namespace !== namespace
      ) {
        console.error('Order ownership/namespace inconsistency detected', {
          checkoutId: parsed.checkoutId,
          namespace,
        });
        throw new HttpsError('internal', 'Order verification failed.');
      }
      return {
        receipt: docToReceipt(orderSnap),
        replayed: true,
      };
    }

    const ownerSnap = await tx.get(ownerRef);
    const activeCheckoutId = ownerSnap.data()?.activeCheckoutId as string | undefined;

    if (!ownerSnap.exists || activeCheckoutId !== parsed.checkoutId) {
      throw new HttpsError(
        'failed-precondition',
        'This checkout is no longer active.',
      );
    }

    if (checkoutData.status !== 'READY') {
      throw new HttpsError(
        'failed-precondition',
        `Checkout cannot be placed in status ${String(checkoutData.status)}.`,
      );
    }

    const orderId = `RLX-${parsed.checkoutId.slice(-8).toUpperCase()}`;

    tx.create(orderRef, {
      orderId,
      checkoutId: parsed.checkoutId,
      uid,
      namespace,
      lines: checkoutData.lines,
      totalQuantity: checkoutData.totalQuantity,
      subtotalMinor: checkoutData.subtotalMinor,
      deliveryFeeMinor: checkoutData.deliveryFeeMinor,
      totalMinor: checkoutData.totalMinor,
      currency: checkoutData.currency,
      deliveryChoice: checkoutData.deliveryChoice,
      deliveryLabel: checkoutData.deliveryLabel,
      customerLabel: checkoutData.customerLabel,
      quoteDigest: checkoutData.quoteDigest,
      createdAt: FieldValue.serverTimestamp(),
    });

    tx.update(checkoutRef, {
      status: 'CONFIRMED',
      orderId,
      confirmedAt: FieldValue.serverTimestamp(),
    });

    return {
      receipt: null as OrderReceipt | null,
      replayed: false,
    };
  });

  if (txResult.replayed && txResult.receipt) {
    return {
      receipt: txResult.receipt,
      replayed: true,
    };
  }

  // Read persisted receipt after commit so serverTimestamp resolves cleanly.
  const persistedSnap = await orderRef.get();
  if (!persistedSnap.exists) {
    throw new HttpsError('internal', 'Order persisted but could not be read.');
  }

  return {
    receipt: docToReceipt(persistedSnap),
    replayed: false,
  };
}

export async function getCheckoutCore(
  db: Firestore,
  uid: string,
  namespace: CheckoutNamespace,
  rawInput: unknown,
): Promise<CheckoutStateResponse> {
  let requestedId: string | undefined;
  if (rawInput !== undefined && rawInput !== null) {
    if (typeof rawInput !== 'object' || Array.isArray(rawInput)) {
      throw new HttpsError('invalid-argument', 'Invalid getCheckout payload.');
    }
    const keys = Object.keys(rawInput);
    if (keys.some((k) => k !== 'checkoutId')) {
      throw new HttpsError('invalid-argument', 'Unexpected field in getCheckout.');
    }
    const maybeId = (rawInput as { checkoutId?: unknown }).checkoutId;
    if (maybeId !== undefined) {
      if (!isValidEntityId(maybeId)) {
        throw new HttpsError('invalid-argument', 'Invalid checkoutId.');
      }
      requestedId = maybeId;
    }
  }

  const cols = getCollections(namespace);
  let targetId: string | undefined = requestedId;

  if (!targetId) {
    const ownerSnap = await db.collection(cols.owners).doc(uid).get();
    if (!ownerSnap.exists) {
      return { checkout: null, receipt: null };
    }
    const activeId = ownerSnap.data()?.activeCheckoutId;
    if (!isValidEntityId(activeId)) {
      return { checkout: null, receipt: null };
    }
    targetId = activeId;
  }

  const resolvedId = targetId;
  const [checkoutSnap, orderSnap] = await Promise.all([
    db.collection(cols.checkouts).doc(resolvedId).get(),
    db.collection(cols.orders).doc(resolvedId).get(),
  ]);

  if (!checkoutSnap.exists) {
    return { checkout: null, receipt: null };
  }

  const checkoutData = checkoutSnap.data()!;
  if (checkoutData.uid !== uid || checkoutData.namespace !== namespace) {
    return { checkout: null, receipt: null };
  }

  const receipt =
    orderSnap.exists && orderSnap.data()?.uid === uid && orderSnap.data()?.namespace === namespace
      ? docToReceipt(orderSnap)
      : null;

  return {
    checkout: stripUidFromQuote(checkoutData),
    receipt,
  };
}

export async function startNewCheckoutCore(
  db: Firestore,
  uid: string,
  namespace: CheckoutNamespace,
  rawInput: unknown,
): Promise<CheckoutStateResponse> {
  let parsed;
  try {
    parsed = validateStartNewCheckoutInput(rawInput);
  } catch (err) {
    if (err instanceof ValidationError) {
      throw new HttpsError('invalid-argument', err.message);
    }
    throw err;
  }

  const cols = getCollections(namespace);
  const ownerRef = db.collection(cols.owners).doc(uid);
  const prevRef = db.collection(cols.checkouts).doc(parsed.previousConfirmedId);
  const nextId = generateId(namespace === 'lab' ? 'lchk' : 'chk');

  const nextQuote = buildQuoteData({
    checkoutId: nextId,
    uid,
    namespace,
    lines: parsed.lines,
    deliveryChoice: parsed.deliveryChoice,
    customerLabel: parsed.customerLabel,
  });

  return db.runTransaction(async (tx) => {
    const [ownerSnap, prevSnap] = await Promise.all([
      tx.get(ownerRef),
      tx.get(prevRef),
    ]);

    if (!ownerSnap.exists) {
      throw new HttpsError('failed-precondition', 'No active checkout owner.');
    }

    const activeId = ownerSnap.data()?.activeCheckoutId as string | undefined;
    if (!activeId || !isValidEntityId(activeId)) {
      throw new HttpsError('failed-precondition', 'Invalid active checkout pointer.');
    }

    if (activeId !== parsed.previousConfirmedId) {
      // Stale or retried transition: recover the current active checkout without creating another.
      const currentRef = db.collection(cols.checkouts).doc(activeId);
      const currentOrderRef = db.collection(cols.orders).doc(activeId);
      const [currentSnap, currentOrderSnap] = await Promise.all([
        tx.get(currentRef),
        tx.get(currentOrderRef),
      ]);
      if (!currentSnap.exists || currentSnap.data()?.uid !== uid) {
        throw new HttpsError('failed-precondition', 'Active checkout not found.');
      }
      return {
        checkout: stripUidFromQuote(currentSnap.data()!),
        receipt: currentOrderSnap.exists ? docToReceipt(currentOrderSnap) : null,
      };
    }

    if (!prevSnap.exists || prevSnap.data()?.uid !== uid || prevSnap.data()?.namespace !== namespace) {
      throw new HttpsError('not-found', 'Previous checkout not found.');
    }

    if (prevSnap.data()?.status !== 'CONFIRMED') {
      throw new HttpsError('failed-precondition', 'Previous checkout is not confirmed.');
    }

    const nextRef = db.collection(cols.checkouts).doc(nextId);
    tx.create(nextRef, {
      ...nextQuote,
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(ownerRef, {
      activeCheckoutId: nextId,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      checkout: stripUidFromQuote(nextQuote as unknown as Record<string, unknown>),
      receipt: null,
    };
  });
}

export async function enforceLabCooldown(db: Firestore, uid: string): Promise<void> {
  const limitRef = db.collection('labLimits').doc(uid);
  const nowMs = Date.now();
  const cooldownMs = 4_000;
  const windowMs = 60 * 60 * 1000;
  const maxRunsPerHour = 40;

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(limitRef);
    const data = snap.data();

    if (data) {
      const lastRunAtMs = (data.lastRunAtMs as number | undefined) ?? 0;
      if (nowMs - lastRunAtMs < cooldownMs) {
        throw new HttpsError(
          'resource-exhausted',
          'Please wait a few seconds before starting another lab run.',
        );
      }

      const windowStartMs = (data.windowStartMs as number | undefined) ?? nowMs;
      const runCount = (data.runCount as number | undefined) ?? 0;
      const withinWindow = nowMs - windowStartMs < windowMs;

      if (withinWindow && runCount >= maxRunsPerHour) {
        throw new HttpsError(
          'resource-exhausted',
          'Hourly lab run limit reached for this anonymous session.',
        );
      }

      tx.set(limitRef, {
        uid,
        lastRunAtMs: nowMs,
        windowStartMs: withinWindow ? windowStartMs : nowMs,
        runCount: withinWindow ? runCount + 1 : 1,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return;
    }

    tx.set(limitRef, {
      uid,
      lastRunAtMs: nowMs,
      windowStartMs: nowMs,
      runCount: 1,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
}
