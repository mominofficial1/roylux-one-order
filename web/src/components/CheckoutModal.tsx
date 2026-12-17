import React, { useEffect, useRef, useState } from 'react';
import {
  CATALOG_BY_ID,
  DELIVERY_CHOICES,
  SAMPLE_CUSTOMERS,
  formatBdt,
  formatDhakaTime,
  type DeliveryChoiceId,
  type SelectionLineInput,
} from '@roylux/shared';
import type { CheckoutMachineState } from '../lib/checkoutMachine';
import { CloseIcon } from './Icons';
import { ProductImage } from './ProductImage';

interface CheckoutModalProps {
  open: boolean;
  isOffline: boolean;
  isSlowSaving: boolean;
  state: CheckoutMachineState;
  draftLines: readonly SelectionLineInput[];
  deliveryChoice: DeliveryChoiceId;
  customerLabel: string;
  onChangeDelivery: (choice: DeliveryChoiceId) => void;
  onChangeCustomer: (label: string) => void;
  onApplySamplePreset: () => void;
  onUpdateExistingQuote: () => void;
  onSubmitOrder: () => void;
  onRetrySameOrder: () => void;
  onStartNewOrder: () => void;
  onClose: () => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  open,
  isOffline,
  isSlowSaving,
  state,
  draftLines,
  deliveryChoice,
  customerLabel,
  onChangeDelivery,
  onChangeCustomer,
  onApplySamplePreset,
  onUpdateExistingQuote,
  onSubmitOrder,
  onRetrySameOrder,
  onStartNewOrder,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const customerInputRef = useRef<HTMLInputElement>(null);
  const [customerError, setCustomerError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => onClose();
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  const quote = state.quote;
  const receipt = state.receipt;
  const isBusy = state.phase === 'submitting' || state.phase === 'checking';

  const draftTotalMinor = draftLines.reduce(
    (sum, l) => sum + CATALOG_BY_ID[l.productId].unitPriceMinor * l.quantity,
    0,
  );
  const displayTotalMinor = quote ? quote.totalMinor : draftTotalMinor;

  const hasQuoteDrift =
    quote !== null &&
    quote.status === 'READY' &&
    (quote.customerLabel !== customerLabel.trim().replace(/\s+/g, ' ') ||
      quote.deliveryChoice !== deliveryChoice ||
      quote.totalMinor !== draftTotalMinor ||
      quote.lines.length !== draftLines.length);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;

    const trimmed = customerLabel.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      setCustomerError('Enter a sample name (2–80 characters) or click Use sample details.');
      customerInputRef.current?.focus();
      return;
    }
    setCustomerError(null);
    onSubmitOrder();
  };

  return (
    <dialog
      ref={dialogRef}
      className="rl-dialog checkout-dialog"
      aria-labelledby="checkout-dialog-title"
    >
      <div className="dialog-head">
        <div>
          <h1 id="checkout-dialog-title" className="dialog-title">
            {receipt ? 'Order Receipt' : 'Review Demo Order'}
          </h1>
          <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
            Demo store · Cash on delivery simulation · No real charge
          </div>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          onClick={() => dialogRef.current?.close()}
          disabled={state.phase === 'submitting'}
          aria-label="Close checkout"
        >
          <CloseIcon />
        </button>
      </div>

      <div className="dialog-body">
        {isOffline && (
          <div className="status-banner error" role="alert">
            You’re offline. We’ll check when you reconnect.
          </div>
        )}

        {state.message && (
          <div
            className={`status-banner ${state.phase === 'error' ? 'error' : state.recovered ? 'ok' : ''}`}
            role="status"
            aria-live="polite"
          >
            {state.message}
          </div>
        )}

        {receipt ? (
          <div className="receipt-card" data-testid="order-receipt">
            <div className="receipt-seal">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <picture>
                  <source srcSet="/images/roylux-crown-dark.webp" type="image/webp" />
                  <img src="/images/roylux-crown-dark.png" alt="" width={18} height={18} className="crown-mark" />
                </picture>
                <span>{state.recovered ? 'We found your order' : 'Confirmed · One durable order'}</span>
              </span>
              <span className="mono">{receipt.orderId}</span>
            </div>

            <div className="receipt-body">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                <span>Checkout ID</span>
                <span className="mono">{receipt.checkoutId}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                <span>Server Time (Dhaka)</span>
                <span className="mono">{formatDhakaTime(receipt.createdAtIso)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                <span>Sample Recipient</span>
                <span>{receipt.customerLabel}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                <span>Delivery Area</span>
                <span>{receipt.deliveryLabel}</span>
              </div>

              <div className="receipt-perforation" style={{ flexDirection: 'column', gap: 10 }}>
                {receipt.lines.map((line) => {
                  const item = CATALOG_BY_ID[line.productId];
                  return (
                    <div
                      key={`${line.productId}-${line.size}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        width: '100%',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <ProductImage item={item} variant="thumb" className="thumb-img" />
                        <div>
                          <div style={{ fontSize: '0.9375rem', fontWeight: 600 }}>
                            #{item.index} {item.colourName}
                          </div>
                          <div className="mono" style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                            Size {line.size} × {line.quantity}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: item.swatchHex }}
                          title={item.colourName}
                        />
                        <span className="mono">{formatBdt(line.lineTotalMinor)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="receipt-perforation">
                <span>Total (Demo COD)</span>
                <span className="mono" style={{ fontSize: '1.125rem' }}>
                  {formatBdt(receipt.totalMinor)}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <form id="checkout-review-form" onSubmit={handleFormSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              style={{
                border: '1px solid var(--divider)',
                borderRadius: 'var(--radius-sm)',
                padding: 12,
                background: 'var(--surface-card)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
                Order Summary {quote ? `· ${quote.checkoutId}` : ''}
              </div>
              {(quote ? quote.lines : draftLines).map((line) => {
                const item = CATALOG_BY_ID[line.productId];
                return (
                  <div
                    key={`${line.productId}-${line.size}`}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <ProductImage item={item} variant="thumb" className="thumb-img" />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.9375rem' }}>
                          {item.name} — {item.colourName}
                        </div>
                        <div className="mono" style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                          Size {line.size} · Qty {line.quantity}
                        </div>
                      </div>
                    </div>
                    <span className="mono" style={{ fontWeight: 600 }}>
                      {formatBdt(item.unitPriceMinor * line.quantity)}
                    </span>
                  </div>
                );
              })}
              <div style={{ borderTop: '1px dashed var(--divider)', paddingTop: 8, display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span style={{ color: 'var(--ink-muted)' }}>Demo delivery fee</span>
                <span className="mono">৳0 (Sample)</span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--ink-muted)' }}>
                Fictional Demo Recipient
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 36, padding: '0 12px', fontSize: '0.8125rem' }}
                disabled={isBusy}
                onClick={() => {
                  setCustomerError(null);
                  onApplySamplePreset();
                }}
              >
                Use sample details
              </button>
            </div>

            <div className="field">
              <label htmlFor="sample-customer" className="field-label">
                Sample Customer Name
              </label>
              <input
                ref={customerInputRef}
                id="sample-customer"
                name="customerLabel"
                type="text"
                className="field-input"
                value={customerLabel}
                disabled={isBusy}
                aria-invalid={customerError ? 'true' : undefined}
                aria-describedby={customerError ? 'sample-customer-err' : undefined}
                onChange={(e) => {
                  setCustomerError(null);
                  onChangeCustomer(e.target.value);
                }}
                placeholder={SAMPLE_CUSTOMERS[0]?.name}
                required
              />
              {customerError && (
                <span id="sample-customer-err" className="field-error" role="alert">
                  {customerError}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="sample-delivery" className="field-label">
                Sample Delivery Area (Cash on Delivery Demo)
              </label>
              <select
                id="sample-delivery"
                name="deliveryChoice"
                className="field-select"
                value={deliveryChoice}
                disabled={isBusy}
                onChange={(e) => onChangeDelivery(e.target.value as DeliveryChoiceId)}
              >
                {DELIVERY_CHOICES.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label} — {choice.area} (৳0)
                  </option>
                ))}
              </select>
            </div>

            {hasQuoteDrift && !isBusy && (
              <div className="status-banner" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <span>Selection changed since quote was prepared.</span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: 36, padding: '0 12px', fontSize: '0.8125rem' }}
                  onClick={onUpdateExistingQuote}
                >
                  Update quote
                </button>
              </div>
            )}

            {isBusy && (
              <div className="status-banner" aria-live="polite">
                {isSlowSaving
                  ? 'Still checking. You can safely refresh.'
                  : 'Saving your order…'}
              </div>
            )}
          </form>
        )}
      </div>

      <div className="dialog-foot">
        {receipt ? (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1 }}
              onClick={onStartNewOrder}
            >
              Start a new order
            </button>
            <button
              type="button"
              className="btn btn-ink"
              style={{ flex: 1 }}
              onClick={() => dialogRef.current?.close()}
            >
              Done
            </button>
          </div>
        ) : state.canRetrySameOrder ? (
          <button
            type="button"
            className="btn btn-citron"
            style={{ width: '100%' }}
            disabled={isBusy || isOffline}
            aria-busy={isBusy}
            onClick={onRetrySameOrder}
          >
            Retry same order · {formatBdt(displayTotalMinor)}
          </button>
        ) : (
          <button
            type="submit"
            form="checkout-review-form"
            className="btn btn-citron"
            style={{ width: '100%' }}
            disabled={isBusy || isOffline || hasQuoteDrift}
            aria-busy={isBusy}
          >
            {isBusy
              ? isSlowSaving
                ? 'Still checking…'
                : 'Saving your order…'
              : `Place demo order · ${formatBdt(displayTotalMinor)}`}
          </button>
        )}
      </div>
    </dialog>
  );
};
