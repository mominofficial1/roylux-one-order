import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CATALOG_BY_ID,
  MAX_LINE_QUANTITY,
  MAX_TOTAL_QUANTITY,
  SAMPLE_CUSTOMERS,
  type DeliveryChoiceId,
  type HoodieSize,
  type ProductId,
  type SelectionLineInput,
} from '@roylux/shared';
import { BagDrawer } from './components/BagDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { Header } from './components/Header';
import {
  INITIAL_CHECKOUT_STATE,
  type CheckoutMachineState,
} from './lib/checkoutMachine';
import {
  callBeginCheckout,
  callGetCheckout,
  callPlaceOrder,
  callStartNewCheckout,
  callWithRetry,
  ensureAnonymousUser,
} from './lib/firebase';
import {
  broadcastCheckoutSync,
  clearPendingMarker,
  readBag,
  readPendingMarker,
  writeBag,
  writePendingMarker,
  type BagLine,
} from './lib/storage';
import { ProofLabPage } from './pages/ProofLabPage';
import { StorefrontPage } from './pages/StorefrontPage';

export const App: React.FC = () => {
  const [route, setRoute] = useState<'store' | 'proof'>(() =>
    window.location.pathname === '/proof' ? 'proof' : 'store',
  );

  // Storefront selection (opens on Forest Green 03)
  const [selectedId, setSelectedId] = useState<ProductId>('roylux-hoodie-forest-green');
  const [selectedSize, setSelectedSize] = useState<HoodieSize>('L');
  const [quantity, setQuantity] = useState<number>(1);

  // Bag state
  const [bagLines, setBagLines] = useState<BagLine[]>(() => readBag());
  const [bagOpen, setBagOpen] = useState(false);
  const [bagPulseKey, setBagPulseKey] = useState(0);
  const [bagAnnouncement, setBagAnnouncement] = useState('');
  const bagButtonRef = useRef<HTMLButtonElement>(null);

  // Checkout state
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutSource, setCheckoutSource] = useState<'bag' | 'order-now'>('order-now');
  const [draftLines, setDraftLines] = useState<SelectionLineInput[]>([]);
  const [deliveryChoice, setDeliveryChoice] = useState<DeliveryChoiceId>(
    SAMPLE_CUSTOMERS[0]!.deliveryChoice,
  );
  const [customerLabel, setCustomerLabel] = useState<string>(SAMPLE_CUSTOMERS[0]!.name);
  const [machine, setMachine] = useState<CheckoutMachineState>(INITIAL_CHECKOUT_STATE);
  const [isOffline, setIsOffline] = useState<boolean>(() => !navigator.onLine);
  const [isSlowSaving, setIsSlowSaving] = useState(false);

  // Synchronous double-submit guard & shared in-flight promise
  const submitGuardRef = useRef(false);
  const inFlightPlaceRef = useRef<Promise<void> | null>(null);

  const navigate = useCallback((path: '/' | '/proof') => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(path === '/proof' ? 'proof' : 'store');
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    document.title =
      route === 'proof'
        ? 'One Order Lab — RoyLux'
        : 'RoyLux — The Colour Index';
  }, [route]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname === '/proof' ? 'proof' : 'store');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    writeBag(bagLines);
  }, [bagLines]);

  const recoverStoreCheckout = useCallback(async (openIfFound = false) => {
    try {
      const user = await ensureAnonymousUser();
      const pending = readPendingMarker(false);
      if (pending && pending.uid !== user.uid) {
        clearPendingMarker(false);
        setMachine({
          ...INITIAL_CHECKOUT_STATE,
          phase: 'error',
          message: 'Session identity changed. Please start a fresh checkout.',
        });
        return;
      }

      const res = await callWithRetry(() =>
        callGetCheckout(pending ? { checkoutId: pending.checkoutId } : undefined),
      );
      const { checkout, receipt } = res.data;

      if (receipt) {
        clearPendingMarker(false);
        setMachine({
          phase: 'confirmed',
          quote: checkout,
          receipt,
          recovered: Boolean(pending),
          message: pending ? 'We found your order.' : null,
          canRetrySameOrder: false,
        });
        if (openIfFound && pending) {
          setCheckoutOpen(true);
        }
        return;
      }

      if (checkout && checkout.status === 'READY') {
        setMachine({
          phase: 'reviewing',
          quote: checkout,
          receipt: null,
          recovered: Boolean(pending),
          message: pending ? 'Recovered your prepared checkout.' : null,
          canRetrySameOrder: false,
        });
        if (openIfFound && pending) {
          setDraftLines(
            checkout.lines.map((l) => ({
              productId: l.productId,
              size: l.size,
              quantity: l.quantity,
            })),
          );
          setDeliveryChoice(checkout.deliveryChoice);
          setCustomerLabel(checkout.customerLabel);
          setCheckoutOpen(true);
        }
      }
    } catch {
      // Transient recovery errors will retry on focus/online.
    }
  }, []);

  useEffect(() => {
    void recoverStoreCheckout(true);

    const onOnline = () => {
      setIsOffline(false);
      void recoverStoreCheckout(false);
    };
    const onOffline = () => setIsOffline(true);
    const onFocus = () => void recoverStoreCheckout(false);
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void recoverStoreCheckout(false);
    };
    const onStorage = () => void recoverStoreCheckout(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('storage', onStorage);

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('roylux-checkout-sync');
      channel.onmessage = () => void recoverStoreCheckout(false);
    } catch {
      // Ignore
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('storage', onStorage);
      channel?.close();
    };
  }, [recoverStoreCheckout]);

  const handleSelectProduct = (id: ProductId) => {
    setSelectedId(id);
    const nextItem = CATALOG_BY_ID[id];
    if (!nextItem.sizes.includes(selectedSize)) {
      setSelectedSize(nextItem.sizes[0] ?? 'L');
    }
  };

  const handleAddToBag = () => {
    const item = CATALOG_BY_ID[selectedId];
    setBagLines((prev) => {
      const totalExisting = prev.reduce((s, l) => s + l.quantity, 0);
      if (totalExisting >= MAX_TOTAL_QUANTITY) {
        setBagAnnouncement(`Bag limit of ${MAX_TOTAL_QUANTITY} hoodies reached.`);
        return prev;
      }
      const idx = prev.findIndex((l) => l.productId === selectedId && l.size === selectedSize);
      if (idx >= 0) {
        const current = prev[idx]!;
        const nextQty = Math.min(
          MAX_LINE_QUANTITY,
          current.quantity + quantity,
          current.quantity + (MAX_TOTAL_QUANTITY - totalExisting),
        );
        const copy = [...prev];
        copy[idx] = { ...current, quantity: nextQty };
        setBagAnnouncement(`Updated ${item.colourName} size ${selectedSize} to ${nextQty}.`);
        return copy;
      }
      const allowedQty = Math.min(quantity, MAX_TOTAL_QUANTITY - totalExisting);
      setBagAnnouncement(`Added ${allowedQty} ${item.colourName} size ${selectedSize} to bag.`);
      return [...prev, { productId: selectedId, size: selectedSize, quantity: allowedQty }];
    });
    setBagPulseKey((k) => k + 1);
  };

  const handleUpdateBagQty = (productId: ProductId, size: HoodieSize, delta: number) => {
    setBagLines((prev) => {
      const next: BagLine[] = [];
      for (const l of prev) {
        if (l.productId === productId && l.size === size) {
          const q = l.quantity + delta;
          if (q > 0 && q <= MAX_LINE_QUANTITY) {
            next.push({ ...l, quantity: q });
          }
        } else {
          next.push(l);
        }
      }
      return next;
    });
  };

  const handleRemoveBagLine = (productId: ProductId, size: HoodieSize) => {
    setBagLines((prev) => prev.filter((l) => !(l.productId === productId && l.size === size)));
  };

  const openReviewForLines = async (
    lines: SelectionLineInput[],
    source: 'bag' | 'order-now',
  ) => {
    setCheckoutSource(source);
    setDraftLines(lines);
    setBagOpen(false);
    setCheckoutOpen(true);

    if (machine.phase === 'confirmed' && machine.receipt) {
      return;
    }

    try {
      const user = await ensureAnonymousUser();
      const res = await callWithRetry(() =>
        callBeginCheckout({
          lines,
          deliveryChoice,
          customerLabel,
          expectedCheckoutId: machine.quote?.status === 'READY' ? machine.quote.checkoutId : undefined,
        }),
      );
      if (res.data.receipt) {
        setMachine({
          phase: 'confirmed',
          quote: res.data.checkout,
          receipt: res.data.receipt,
          recovered: true,
          message: 'We found your order.',
          canRetrySameOrder: false,
        });
        return;
      }
      if (res.data.checkout) {
        writePendingMarker({
          version: 1,
          uid: user.uid,
          checkoutId: res.data.checkout.checkoutId,
          quoteDigest: res.data.checkout.quoteDigest,
          source,
          updatedAt: Date.now(),
        });
        setMachine({
          phase: 'reviewing',
          quote: res.data.checkout,
          receipt: null,
          recovered: false,
          message: null,
          canRetrySameOrder: false,
        });
      }
    } catch (err) {
      setMachine((prev) => ({
        ...prev,
        phase: 'error',
        message: err instanceof Error ? err.message : 'Unable to prepare checkout.',
      }));
    }
  };

  const handleUpdateExistingQuote = async () => {
    await openReviewForLines(draftLines, checkoutSource);
  };

  const executePlaceOrder = async (checkoutId: string, quoteDigest: string) => {
    if (submitGuardRef.current) {
      return inFlightPlaceRef.current ?? undefined;
    }
    submitGuardRef.current = true;

    const run = (async () => {
      setIsSlowSaving(false);
      setMachine((prev) => ({
        ...prev,
        phase: 'submitting',
        message: null,
        canRetrySameOrder: false,
      }));

      const slowTimer = window.setTimeout(() => {
        setIsSlowSaving(true);
      }, 2200);

      try {
        const user = await ensureAnonymousUser();
        writePendingMarker({
          version: 1,
          uid: user.uid,
          checkoutId,
          quoteDigest,
          source: checkoutSource,
          updatedAt: Date.now(),
        });

        const res = await callPlaceOrder({ checkoutId, quoteDigest });
        clearPendingMarker(false);
        broadcastCheckoutSync('confirmed');

        if (checkoutSource === 'bag') {
          setBagLines([]);
        }

        setMachine({
          phase: 'confirmed',
          quote: machine.quote ? { ...machine.quote, status: 'CONFIRMED' } : null,
          receipt: res.data.receipt,
          recovered: res.data.replayed,
          message: res.data.replayed ? 'We found your order.' : null,
          canRetrySameOrder: false,
        });
      } catch (err) {
        // Reconcile with server before declaring failure
        try {
          setMachine((prev) => ({ ...prev, phase: 'checking' }));
          const check = await callWithRetry(() => callGetCheckout({ checkoutId }));
          if (check.data.receipt) {
            clearPendingMarker(false);
            if (checkoutSource === 'bag') setBagLines([]);
            setMachine({
              phase: 'confirmed',
              quote: check.data.checkout,
              receipt: check.data.receipt,
              recovered: true,
              message: 'We found your order.',
              canRetrySameOrder: false,
            });
            return;
          }
          if (check.data.checkout && check.data.checkout.status === 'READY') {
            setMachine({
              phase: 'error',
              quote: check.data.checkout,
              receipt: null,
              recovered: false,
              message: 'Could not confirm yet. Safe to retry the same order.',
              canRetrySameOrder: true,
            });
            return;
          }
        } catch {
          // Fall through to recoverable error
        }

        setMachine((prev) => ({
          ...prev,
          phase: 'error',
          message: err instanceof Error ? err.message : 'Order check failed. Safe to retry.',
          canRetrySameOrder: true,
        }));
      } finally {
        window.clearTimeout(slowTimer);
        setIsSlowSaving(false);
        submitGuardRef.current = false;
        inFlightPlaceRef.current = null;
      }
    })();

    inFlightPlaceRef.current = run;
    return run;
  };

  const handleSubmitOrder = async () => {
    if (submitGuardRef.current || isOffline) return;

    let targetQuote = machine.quote;
    if (!targetQuote || targetQuote.status !== 'READY') {
      const user = await ensureAnonymousUser();
      const res = await callBeginCheckout({
        lines: draftLines,
        deliveryChoice,
        customerLabel,
      });
      if (res.data.receipt) {
        setMachine({
          phase: 'confirmed',
          quote: res.data.checkout,
          receipt: res.data.receipt,
          recovered: true,
          message: 'We found your order.',
          canRetrySameOrder: false,
        });
        return;
      }
      targetQuote = res.data.checkout;
      if (!targetQuote) return;
      writePendingMarker({
        version: 1,
        uid: user.uid,
        checkoutId: targetQuote.checkoutId,
        quoteDigest: targetQuote.quoteDigest,
        source: checkoutSource,
        updatedAt: Date.now(),
      });
    }

    await executePlaceOrder(targetQuote.checkoutId, targetQuote.quoteDigest);
  };

  const handleRetrySameOrder = async () => {
    if (!machine.quote) return;
    await executePlaceOrder(machine.quote.checkoutId, machine.quote.quoteDigest);
  };

  const handleStartNewOrder = async () => {
    if (!machine.receipt) return;
    try {
      const user = await ensureAnonymousUser();
      const lines =
        draftLines.length > 0
          ? draftLines
          : [{ productId: selectedId, size: selectedSize, quantity }];

      const res = await callStartNewCheckout({
        previousConfirmedId: machine.receipt.checkoutId,
        lines,
        deliveryChoice,
        customerLabel,
      });
      if (res.data.checkout) {
        writePendingMarker({
          version: 1,
          uid: user.uid,
          checkoutId: res.data.checkout.checkoutId,
          quoteDigest: res.data.checkout.quoteDigest,
          source: checkoutSource,
          updatedAt: Date.now(),
        });
        setMachine({
          phase: 'reviewing',
          quote: res.data.checkout,
          receipt: null,
          recovered: false,
          message: null,
          canRetrySameOrder: false,
        });
      }
    } catch (err) {
      setMachine((prev) => ({
        ...prev,
        phase: 'error',
        message: err instanceof Error ? err.message : 'Unable to start a new checkout.',
      }));
    }
  };

  const totalBagCount = bagLines.reduce((s, l) => s + l.quantity, 0);

  return (
    <>
      <Header
        route={route}
        bagCount={totalBagCount}
        bagPulseKey={bagPulseKey}
        bagButtonRef={bagButtonRef}
        onNavigate={navigate}
        onOpenBag={() => setBagOpen(true)}
      />

      {route === 'proof' ? (
        <ProofLabPage onBackToShop={() => navigate('/')} />
      ) : (
        <StorefrontPage
          selectedId={selectedId}
          selectedSize={selectedSize}
          quantity={quantity}
          bagButtonRef={bagButtonRef}
          onSelectProduct={handleSelectProduct}
          onSelectSize={setSelectedSize}
          onChangeQty={setQuantity}
          onAddToBag={handleAddToBag}
          onOrderNow={() =>
            void openReviewForLines(
              [{ productId: selectedId, size: selectedSize, quantity }],
              'order-now',
            )
          }
        />
      )}

      <footer className="site-footer">
        <span>Developed by Momin</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <picture>
            <source srcSet="/images/roylux-logo-dark.webp" type="image/webp" />
            <img
              src="/images/roylux-logo-dark.png"
              alt="RoyLux"
              width={436}
              height={210}
              className="footer-logo"
            />
          </picture>
          <span className="mono" style={{ fontSize: '0.75rem' }}>
            The Colour Index
          </span>
        </span>
      </footer>

      <BagDrawer
        open={bagOpen}
        lines={bagLines}
        announcement={bagAnnouncement}
        onClose={() => setBagOpen(false)}
        onUpdateQty={handleUpdateBagQty}
        onRemoveLine={handleRemoveBagLine}
        onCheckoutBag={() => void openReviewForLines(bagLines, 'bag')}
      />

      <CheckoutModal
        open={checkoutOpen}
        isOffline={isOffline}
        isSlowSaving={isSlowSaving}
        state={machine}
        draftLines={draftLines}
        deliveryChoice={deliveryChoice}
        customerLabel={customerLabel}
        onChangeDelivery={setDeliveryChoice}
        onChangeCustomer={setCustomerLabel}
        onApplySamplePreset={() => {
          const preset = SAMPLE_CUSTOMERS[0]!;
          setCustomerLabel(preset.name);
          setDeliveryChoice(preset.deliveryChoice);
        }}
        onUpdateExistingQuote={() => void handleUpdateExistingQuote()}
        onSubmitOrder={() => void handleSubmitOrder()}
        onRetrySameOrder={() => void handleRetrySameOrder()}
        onStartNewOrder={() => void handleStartNewOrder()}
        onClose={() => setCheckoutOpen(false)}
      />
    </>
  );
};
