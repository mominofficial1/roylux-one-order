import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  formatBdt,
  formatDhakaTime,
  type CheckoutQuote,
  type OrderReceipt,
} from '@roylux/shared';
import {
  callLabGetCheckout,
  callLabPlaceOrder,
  callLabPrepareCheckout,
  callLabStartNewCheckout,
  callLabVerifyOrderCount,
  ensureAnonymousUser,
} from '../lib/firebase';
import {
  clearPendingMarker,
  readPendingMarker,
  writePendingMarker,
} from '../lib/storage';

interface ProofLabPageProps {
  onBackToShop: () => void;
}

interface StitchSlot {
  readonly index: number;
  readonly status: 'idle' | 'created' | 'replayed' | 'unresolved';
  readonly orderId?: string;
}

interface BurstSummary {
  readonly attempts: number;
  readonly createdCount: number;
  readonly replayedCount: number;
  readonly unresolvedCount: number;
  readonly uniqueOrderIds: string[];
  readonly verifiedCount: number | null;
  readonly checkoutId: string;
}

export const ProofLabPage: React.FC<ProofLabPageProps> = ({ onBackToShop }) => {
  const prefersReducedMotion = useReducedMotion();
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [receipt, setReceipt] = useState<OrderReceipt | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('Initializing isolated lab session…');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [slots, setSlots] = useState<StitchSlot[]>(
    Array.from({ length: 10 }, (_, i) => ({ index: i + 1, status: 'idle' })),
  );
  const [burstSummary, setBurstSummary] = useState<BurstSummary | null>(null);
  const [lostSimNote, setLostSimNote] = useState<string | null>(null);
  const [secondReceipt, setSecondReceipt] = useState<OrderReceipt | null>(null);
  const [copied, setCopied] = useState(false);

  const syncLabState = async () => {
    setErrorMsg(null);
    const user = await ensureAnonymousUser();
    const pending = readPendingMarker(true);
    const res = await callLabGetCheckout(
      pending && pending.uid === user.uid ? { checkoutId: pending.checkoutId } : undefined,
    );
    if (res.data.receipt) {
      setReceipt(res.data.receipt);
      setQuote(res.data.checkout);
      clearPendingMarker(true);
      setStatusMsg('Recovered existing lab receipt from backend.');
      return;
    }
    if (res.data.checkout) {
      setQuote(res.data.checkout);
      setReceipt(null);
      setStatusMsg(`Lab checkout ready: ${res.data.checkout.checkoutId}`);
      return;
    }
    const prep = await callLabPrepareCheckout(undefined);
    setQuote(prep.data.checkout);
    setReceipt(prep.data.receipt);
    setStatusMsg(`Lab checkout ready: ${prep.data.checkout?.checkoutId ?? ''}`);
  };

  useEffect(() => {
    void syncLabState().catch((err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach lab backend.');
    });
  }, []);

  const ensureReadyCheckout = async (): Promise<CheckoutQuote> => {
    if (quote && quote.status === 'READY') return quote;
    const prep = await callLabPrepareCheckout(undefined);
    if (!prep.data.checkout) {
      throw new Error('Could not prepare lab checkout.');
    }
    setQuote(prep.data.checkout);
    setReceipt(prep.data.receipt);
    return prep.data.checkout;
  };

  // Scenario 1: Send 10 at once
  const handleSendTenAtOnce = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    setBurstSummary(null);
    setSlots(Array.from({ length: 10 }, (_, i) => ({ index: i + 1, status: 'idle' })));

    try {
      await ensureAnonymousUser();
      const target = await ensureReadyCheckout();
      setStatusMsg(`Sending 10 concurrent labPlaceOrder calls for ${target.checkoutId}…`);

      const promises = Array.from({ length: 10 }, (_, idx) =>
        callLabPlaceOrder({
          checkoutId: target.checkoutId,
          quoteDigest: target.quoteDigest,
        }).then((res) => {
          setSlots((prev) =>
            prev.map((s) =>
              s.index === idx + 1
                ? {
                    index: s.index,
                    status: res.data.replayed ? 'replayed' : 'created',
                    orderId: res.data.receipt.orderId,
                  }
                : s,
            ),
          );
          return res.data;
        }),
      );

      const settled = await Promise.allSettled(promises);

      let createdCount = 0;
      let replayedCount = 0;
      let unresolvedCount = 0;
      const orderIds = new Set<string>();
      let latestReceipt: OrderReceipt | null = null;

      settled.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          orderIds.add(res.value.receipt.orderId);
          latestReceipt = res.value.receipt;
          if (res.value.replayed) replayedCount += 1;
          else createdCount += 1;
        } else {
          unresolvedCount += 1;
          setSlots((prev) =>
            prev.map((s) => (s.index === idx + 1 ? { index: s.index, status: 'unresolved' } : s)),
          );
        }
      });

      const verifyRes = await callLabVerifyOrderCount({ checkoutId: target.checkoutId });
      if (latestReceipt) {
        setReceipt(latestReceipt);
        setQuote({ ...target, status: 'CONFIRMED' });
      }

      setBurstSummary({
        attempts: 10,
        createdCount,
        replayedCount,
        unresolvedCount,
        uniqueOrderIds: Array.from(orderIds),
        verifiedCount: verifyRes.data.verifiedCount,
        checkoutId: target.checkoutId,
      });
      setStatusMsg('10-request burst complete with server count verification.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Burst test failed.');
    } finally {
      setBusy(false);
    }
  };

  // Scenario 2: Lose the confirmation
  const handleLoseConfirmation = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    setLostSimNote(null);

    try {
      const user = await ensureAnonymousUser();
      const target = await ensureReadyCheckout();

      writePendingMarker(
        {
          version: 1,
          uid: user.uid,
          checkoutId: target.checkoutId,
          quoteDigest: target.quoteDigest,
          source: 'order-now',
          updatedAt: Date.now(),
        },
        true,
      );

      // Deliberately discard the successful response at the client boundary (simulation).
      await callLabPlaceOrder({
        checkoutId: target.checkoutId,
        quoteDigest: target.quoteDigest,
      });

      setLostSimNote(
        `Simulated lost response for ${target.checkoutId}. Pending marker saved. Reloading /proof or clicking Recover will retrieve the original receipt without creating a second order.`,
      );
      setStatusMsg('Response discarded at client boundary. Ready to recover or reload.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lost-response simulation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverLost = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await syncLabState();
      setLostSimNote('Recovered original receipt via labGetCheckout.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Recovery failed.');
    } finally {
      setBusy(false);
    }
  };

  // Scenario 3: Try a real second purchase
  const handleSecondPurchase = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    setSecondReceipt(null);

    try {
      await ensureAnonymousUser();
      let firstReceipt = receipt;
      if (!firstReceipt) {
        const target = await ensureReadyCheckout();
        const firstRes = await callLabPlaceOrder({
          checkoutId: target.checkoutId,
          quoteDigest: target.quoteDigest,
        });
        firstReceipt = firstRes.data.receipt;
        setReceipt(firstReceipt);
      }

      const nextRes = await callLabStartNewCheckout({
        previousConfirmedId: firstReceipt.checkoutId,
      });
      const nextQuote = nextRes.data.checkout;
      if (!nextQuote) throw new Error('Failed to start second lab checkout.');

      const secondRes = await callLabPlaceOrder({
        checkoutId: nextQuote.checkoutId,
        quoteDigest: nextQuote.quoteDigest,
      });
      setSecondReceipt(secondRes.data.receipt);
      setQuote({ ...nextQuote, status: 'CONFIRMED' });
      setStatusMsg('Created a distinct second order via explicit labStartNewCheckout.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Second purchase test failed.');
    } finally {
      setBusy(false);
    }
  };

  const fullBurstPass =
    burstSummary !== null &&
    burstSummary.attempts === 10 &&
    burstSummary.unresolvedCount === 0 &&
    burstSummary.uniqueOrderIds.length === 1 &&
    burstSummary.verifiedCount === 1;

  const copySanitizedResult = async () => {
    const payload = {
      checkoutId: quote?.checkoutId ?? null,
      burstSummary,
      receiptOrderId: receipt?.orderId ?? null,
      secondReceiptOrderId: secondReceipt?.orderId ?? null,
    };
    await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <main className="canvas">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="mono" style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
            ONE ORDER LAB · ISOLATED SAMPLE NAMESPACE
          </div>
          <h1 className="product-title" style={{ marginTop: 4 }}>
            Can you make it order twice?
          </h1>
          <p style={{ margin: '6px 0 0', color: 'var(--ink-muted)', fontSize: '0.9375rem' }}>
            These tests use sample data in an isolated namespace and never place a customer order.
          </p>
        </div>

        <button type="button" className="btn btn-secondary" onClick={onBackToShop}>
          ← Back to shopping
        </button>
      </div>

      <div className="status-banner" style={{ marginTop: 16 }} aria-live="polite">
        <strong>Status:</strong> {statusMsg}
      </div>

      {errorMsg && (
        <div className="status-banner error" style={{ marginTop: 12 }} role="alert">
          {errorMsg}
        </div>
      )}

      <div className="proof-grid">
        {/* Scenario 1 */}
        <section className="proof-card" aria-labelledby="s1-title">
          <div>
            <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
              SCENARIO 01
            </div>
            <h2 id="s1-title" style={{ margin: '4px 0', fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>
              Send 10 at once
            </h2>
            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
              Fires 10 concurrent <code className="mono">Promise.allSettled</code> requests for one prepared lab checkout, bypassing the UI guard, then verifies stored count on the server.
            </p>
          </div>

          <div className="stitch-marks" aria-label="10 concurrent request slots">
            {slots.map((slot) => (
              <motion.div
                key={slot.index}
                className={`stitch-mark ${slot.status !== 'idle' ? slot.status : ''}`}
                animate={
                  fullBurstPass && !prefersReducedMotion
                    ? { scale: [1, 0.94, 1] }
                    : undefined
                }
                transition={{ duration: 0.35 }}
              >
                {slot.status === 'idle'
                  ? `#${slot.index}`
                  : slot.status === 'created'
                    ? '1st'
                    : slot.status === 'replayed'
                      ? 'Rep'
                      : 'Err'}
              </motion.div>
            ))}
          </div>

          {burstSummary && (
            <div className="receipt-card" style={{ padding: 12, fontSize: '0.8125rem' }}>
              <div>Attempts: <strong className="mono">{burstSummary.attempts}</strong></div>
              <div>Created: <strong className="mono">{burstSummary.createdCount}</strong> · Replayed: <strong className="mono">{burstSummary.replayedCount}</strong> · Unresolved: <strong className="mono">{burstSummary.unresolvedCount}</strong></div>
              <div>Unique Receipt IDs: <strong className="mono">{burstSummary.uniqueOrderIds.join(', ') || 'None'}</strong></div>
              <div>Server Verified DB Count: <strong className="mono">{burstSummary.verifiedCount ?? '—'}</strong></div>
              {fullBurstPass && (
                <div className="receipt-seal" style={{ marginTop: 8, borderRadius: 4 }}>
                  <span>PASS · 10 calls → 1 durable order</span>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            className="btn btn-citron"
            disabled={busy}
            onClick={handleSendTenAtOnce}
          >
            Send 10 at once
          </button>
        </section>

        {/* Scenario 2 */}
        <section className="proof-card" aria-labelledby="s2-title">
          <div>
            <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
              SCENARIO 02
            </div>
            <h2 id="s2-title" style={{ margin: '4px 0', fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>
              Lose the confirmation
            </h2>
            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
              Simulation: sends one order, discards the reply at the client boundary, preserves the pending marker, and recovers the exact original receipt.
            </p>
          </div>

          {lostSimNote && (
            <div className="status-banner ok" style={{ fontSize: '0.8125rem' }}>
              {lostSimNote}
            </div>
          )}

          {receipt && (
            <div className="status-banner" style={{ fontSize: '0.8125rem' }}>
              Active Receipt: <strong className="mono">{receipt.orderId}</strong>
              <br />
              Time: <span className="mono">{formatDhakaTime(receipt.createdAtIso)}</span>
              <br />
              Total: <span className="mono">{formatBdt(receipt.totalMinor)}</span>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 'auto' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={handleLoseConfirmation}
            >
              Simulate lost response
            </button>
            <button
              type="button"
              className="btn btn-ink"
              disabled={busy}
              onClick={handleRecoverLost}
            >
              Recover / Replay original ID
            </button>
          </div>
        </section>

        {/* Scenario 3 */}
        <section className="proof-card" aria-labelledby="s3-title">
          <div>
            <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
              SCENARIO 03
            </div>
            <h2 id="s3-title" style={{ margin: '4px 0', fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>
              Try a real second purchase
            </h2>
            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
              Explicitly starts a fresh lab checkout after confirmation for the same SKU and produces two distinct receipt IDs.
            </p>
          </div>

          {receipt && secondReceipt && (
            <div className="receipt-card" style={{ padding: 12, fontSize: '0.8125rem' }}>
              <div>Order 1: <strong className="mono">{receipt.orderId}</strong> ({receipt.checkoutId})</div>
              <div>Order 2: <strong className="mono">{secondReceipt.orderId}</strong> ({secondReceipt.checkoutId})</div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 'auto' }}>
            <button
              type="button"
              className="btn btn-citron"
              disabled={busy}
              onClick={handleSecondPurchase}
            >
              Try a real second purchase
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={copySanitizedResult}
            >
              {copied ? 'Copied JSON ✓' : 'Copy sanitized result'}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
};
