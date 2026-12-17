import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, getApps, deleteApp as deleteAdminApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { initializeApp as initClientApp, getApps as getClientApps, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore as getClientDb, setDoc, terminate } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';

const PROJECT_ID = 'roylux-one-order-5113e';

process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';

const adminApp = getApps().length === 0 ? initializeApp({ projectId: PROJECT_ID }) : getApps()[0]!;
const adminDb = getFirestore(adminApp);

function createClient(name: string) {
  const existing = getClientApps().find((a) => a.name === name);
  const app =
    existing ??
    initClientApp(
      {
        apiKey: 'demo-key',
        authDomain: `${PROJECT_ID}.firebaseapp.com`,
        projectId: PROJECT_ID,
      },
      name,
    );
  const auth = getAuth(app);
  const db = getClientDb(app);
  const fns = getFunctions(app, 'us-central1');
  if (!existing) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  }
  return { app, auth, db, fns };
}

describe('RoyLux One-Order Emulator Suite', () => {
  let uidA = '';
  let clientA: ReturnType<typeof createClient>;
  let clientB: ReturnType<typeof createClient>;
  let unauthClient: ReturnType<typeof createClient>;

  before(async () => {
    clientA = createClient(`clientA-${Date.now()}`);
    clientB = createClient(`clientB-${Date.now()}`);
    unauthClient = createClient(`unauth-${Date.now()}`);
    const credA = await signInAnonymously(clientA.auth);
    await signInAnonymously(clientB.auth);
    uidA = credA.user.uid;
  });

  after(async () => {
    await terminate(clientA.db).catch(() => undefined);
    await terminate(clientB.db).catch(() => undefined);
    await terminate(unauthClient.db).catch(() => undefined);
    await Promise.all([
      deleteApp(clientA.app).catch(() => undefined),
      deleteApp(clientB.app).catch(() => undefined),
      deleteApp(unauthClient.app).catch(() => undefined),
      deleteAdminApp(adminApp).catch(() => undefined),
    ]);
  });

  it('converges 20 concurrent beginCheckout calls and 20 parallel placeOrder calls to 1 durable order', async () => {
    const begin = httpsCallable<unknown, { checkout: { checkoutId: string; quoteDigest: string } }>(
      clientA.fns,
      'beginCheckout',
    );
    const place = httpsCallable<unknown, { receipt: { orderId: string; totalQuantity: number }; replayed: boolean }>(
      clientA.fns,
      'placeOrder',
    );

    const payload = {
      lines: [{ productId: 'roylux-hoodie-forest-green', size: 'L', quantity: 2 }],
      deliveryChoice: 'dhaka-sample',
      customerLabel: 'Ayesha Rahman (Sample)',
    };

    const beginResults = await Promise.all(Array.from({ length: 20 }, () => begin(payload)));
    const checkoutIds = new Set(beginResults.map((r) => r.data.checkout.checkoutId));
    assert.equal(checkoutIds.size, 1, 'All 20 concurrent begins must converge on one checkoutId');

    const { checkoutId, quoteDigest } = beginResults[0]!.data.checkout;

    const placeResults = await Promise.all(
      Array.from({ length: 20 }, () => place({ checkoutId, quoteDigest })),
    );

    const created = placeResults.filter((r) => !r.data.replayed);
    const replayed = placeResults.filter((r) => r.data.replayed);
    assert.equal(created.length, 1, 'Exactly 1 original creation');
    assert.equal(replayed.length, 19, 'Exactly 19 replays');

    const orderIds = new Set(placeResults.map((r) => r.data.receipt.orderId));
    assert.equal(orderIds.size, 1, 'All replies must share the same orderId');
    assert.equal(placeResults[0]!.data.receipt.totalQuantity, 2, 'Quantity of 2 stays 2');

    // Verify independently via Admin SDK
    const orderSnap = await adminDb.collection('orders').doc(checkoutId).get();
    assert.equal(orderSnap.exists, true);
    assert.equal(orderSnap.data()?.uid, uidA);
    assert.equal(orderSnap.data()?.totalQuantity, 2);

    const countSnap = await adminDb.collection('orders').where('checkoutId', '==', checkoutId).count().get();
    assert.equal(countSnap.data().count, 1);
  });

  it('allows a legitimate second purchase via startNewCheckout and keeps old replay working', async () => {
    const getCheckout = httpsCallable<unknown, { checkout: { checkoutId: string } | null }>(
      clientA.fns,
      'getCheckout',
    );
    const startNew = httpsCallable<unknown, { checkout: { checkoutId: string; quoteDigest: string } }>(
      clientA.fns,
      'startNewCheckout',
    );
    const place = httpsCallable<unknown, { receipt: { orderId: string; checkoutId: string }; replayed: boolean }>(
      clientA.fns,
      'placeOrder',
    );

    const current = await getCheckout();
    const firstId = current.data.checkout!.checkoutId;
    const firstOrderSnap = await adminDb.collection('orders').doc(firstId).get();
    const firstDigest = firstOrderSnap.data()!.quoteDigest as string;

    const next = await startNew({
      previousConfirmedId: firstId,
      lines: [{ productId: 'roylux-hoodie-burgundy', size: 'M', quantity: 1 }],
      deliveryChoice: 'pickup-sample',
      customerLabel: 'Ayesha Rahman (Sample)',
    });
    const secondId = next.data.checkout.checkoutId;
    assert.notEqual(secondId, firstId);

    const secondOrder = await place({
      checkoutId: secondId,
      quoteDigest: next.data.checkout.quoteDigest,
    });
    assert.equal(secondOrder.data.replayed, false);

    // Old placement retry still returns its own original receipt
    const oldReplay = await place({ checkoutId: firstId, quoteDigest: firstDigest });
    assert.equal(oldReplay.data.replayed, true);
    assert.equal(oldReplay.data.receipt.checkoutId, firstId);
  });

  it('races an edit against placement safely and keeps store and lab isolated', async () => {
    const beginB = httpsCallable<unknown, { checkout: { checkoutId: string; quoteDigest: string } }>(
      clientB.fns,
      'beginCheckout',
    );
    const placeB = httpsCallable<unknown, { receipt: { orderId: string }; replayed: boolean }>(
      clientB.fns,
      'placeOrder',
    );

    const initB = await beginB({
      lines: [{ productId: 'roylux-hoodie-cream', size: 'M', quantity: 1 }],
      deliveryChoice: 'dhaka-sample',
      customerLabel: 'Race Tester',
    });

    // Race supersede edit against placement of original READY checkout
    const [editRes, placeRes] = await Promise.allSettled([
      beginB({
        lines: [{ productId: 'roylux-hoodie-black', size: 'XL', quantity: 1 }],
        deliveryChoice: 'dhaka-sample',
        customerLabel: 'Race Tester',
        expectedCheckoutId: initB.data.checkout.checkoutId,
      }),
      placeB({
        checkoutId: initB.data.checkout.checkoutId,
        quoteDigest: initB.data.checkout.quoteDigest,
      }),
    ]);

    assert.equal(editRes.status, 'fulfilled');
    const orderSnap = await adminDb.collection('orders').doc(initB.data.checkout.checkoutId).get();
    if (placeRes.status === 'fulfilled') {
      assert.equal(orderSnap.exists, true);
    } else {
      assert.equal(orderSnap.exists, false);
    }

    // Lab isolation test
    const labPrep = httpsCallable<unknown, { checkout: { checkoutId: string; quoteDigest: string } }>(
      clientB.fns,
      'labPrepareCheckout',
    );
    const labPlace = httpsCallable<unknown, { receipt: { orderId: string }; replayed: boolean }>(
      clientB.fns,
      'labPlaceOrder',
    );
    const labVerify = httpsCallable<unknown, { verifiedCount: number }>(
      clientB.fns,
      'labVerifyOrderCount',
    );

    const prep = await labPrep();
    const labId = prep.data.checkout.checkoutId;
    const labBurst = await Promise.all(
      Array.from({ length: 10 }, () =>
        labPlace({ checkoutId: labId, quoteDigest: prep.data.checkout.quoteDigest }),
      ),
    );
    assert.equal(labBurst.filter((r) => !r.data.replayed).length, 1);
    assert.equal(labBurst.filter((r) => r.data.replayed).length, 9);

    const verified = await labVerify({ checkoutId: labId });
    assert.equal(verified.data.verifiedCount, 1);

    // Ensure lab order did not leak into store orders collection
    const storeLeak = await adminDb.collection('orders').doc(labId).get();
    assert.equal(storeLeak.exists, false);
  });

  it('rejects unauthenticated, cross-owner, bad digest, invalid input, and direct Firestore access', async () => {
    // Unauthenticated rejected
    await assert.rejects(
      httpsCallable(unauthClient.fns, 'beginCheckout')({
        lines: [{ productId: 'roylux-hoodie-black', size: 'M', quantity: 1 }],
        deliveryChoice: 'dhaka-sample',
        customerLabel: 'Anon Check',
      }),
    );

    // Direct Firestore read/write denied
    await assert.rejects(getDoc(doc(clientA.db, 'orders', 'nonexistent')));
    await assert.rejects(setDoc(doc(clientA.db, 'orders', 'tamper'), { uid: uidA }));

    const beginB = httpsCallable(clientB.fns, 'beginCheckout');
    const placeB = httpsCallable(clientB.fns, 'placeOrder');

    // Invalid size, bad quantity, & client price override rejected
    await assert.rejects(
      beginB({
        lines: [{ productId: 'roylux-hoodie-black', size: 'XXXL', quantity: 1 }],
        deliveryChoice: 'dhaka-sample',
        customerLabel: 'Test User',
      }),
    );
    await assert.rejects(
      beginB({
        lines: [{ productId: 'roylux-hoodie-black', size: 'M', quantity: 99 }],
        deliveryChoice: 'dhaka-sample',
        customerLabel: 'Test User',
      }),
    );
    await assert.rejects(
      beginB({
        lines: [{ productId: 'roylux-hoodie-black', size: 'M', quantity: 1 }],
        deliveryChoice: 'dhaka-sample',
        customerLabel: 'Test User',
        totalMinor: 100,
      }),
    );

    // Cross-owner placeOrder & bad digest rejected
    const activeA = await adminDb.collection('checkoutOwners').doc(uidA).get();
    const idA = activeA.data()!.activeCheckoutId as string;
    const chkA = await adminDb.collection('checkouts').doc(idA).get();
    await assert.rejects(
      placeB({ checkoutId: idA, quoteDigest: chkA.data()!.quoteDigest }),
    );
    await assert.rejects(
      httpsCallable(clientA.fns, 'placeOrder')({
        checkoutId: idA,
        quoteDigest: 'f'.repeat(64),
      }),
    );
  });
});
