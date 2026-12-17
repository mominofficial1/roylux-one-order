import React, { useEffect, useRef } from 'react';
import {
  CATALOG_BY_ID,
  MAX_LINE_QUANTITY,
  MAX_TOTAL_QUANTITY,
  formatBdt,
  type HoodieSize,
  type ProductId,
} from '@roylux/shared';
import type { BagLine } from '../lib/storage';
import { CloseIcon, TrashIcon } from './Icons';
import { ProductImage } from './ProductImage';

interface BagDrawerProps {
  open: boolean;
  lines: readonly BagLine[];
  announcement: string;
  onClose: () => void;
  onUpdateQty: (productId: ProductId, size: HoodieSize, delta: number) => void;
  onRemoveLine: (productId: ProductId, size: HoodieSize) => void;
  onCheckoutBag: () => void;
}

export const BagDrawer: React.FC<BagDrawerProps> = ({
  open,
  lines,
  announcement,
  onClose,
  onUpdateQty,
  onRemoveLine,
  onCheckoutBag,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);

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

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };
    const onCloseEvent = () => {
      onClose();
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    dialog.addEventListener('close', onCloseEvent);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
      dialog.removeEventListener('close', onCloseEvent);
    };
  }, [onClose]);

  const totalQty = lines.reduce((sum, l) => sum + l.quantity, 0);
  const subtotalMinor = lines.reduce(
    (sum, l) => sum + CATALOG_BY_ID[l.productId].unitPriceMinor * l.quantity,
    0,
  );

  return (
    <dialog
      ref={dialogRef}
      className="rl-dialog bag-dialog"
      aria-labelledby="bag-drawer-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-head">
        <h1 id="bag-drawer-title" className="dialog-title">
          Bag ({totalQty})
        </h1>
        <button
          type="button"
          className="icon-close-btn"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close bag"
        >
          <CloseIcon />
        </button>
      </div>

      <div className="visually-hidden" aria-live="polite">
        {announcement}
      </div>

      <div className="dialog-body">
        {lines.length === 0 ? (
          <div className="status-banner">
            Your bag is empty. Pick a colourway and size to add a hoodie, or use Order now for a single-item checkout.
          </div>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {lines.map((line) => {
              const item = CATALOG_BY_ID[line.productId];
              const atMax = line.quantity >= MAX_LINE_QUANTITY || totalQty >= MAX_TOTAL_QUANTITY;
              return (
                <li
                  key={`${line.productId}-${line.size}`}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '64px 1fr',
                    gap: 12,
                    padding: 12,
                    border: '1px solid var(--divider)',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--surface-card)',
                  }}
                >
                  <ProductImage
                    item={item}
                    variant="thumb"
                    className="thumb-img"
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {item.name} — {item.colourName}
                        </div>
                        <div className="mono" style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                          #{item.index} · Size {line.size} · {formatBdt(item.unitPriceMinor)}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="icon-close-btn"
                        style={{ width: 36, height: 36 }}
                        onClick={() => onRemoveLine(line.productId, line.size)}
                        aria-label={`Remove ${item.colourName} size ${line.size}`}
                      >
                        <TrashIcon />
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div className="stepper">
                        <button
                          type="button"
                          className="stepper-btn"
                          style={{ width: 36, height: 36 }}
                          onClick={() => onUpdateQty(line.productId, line.size, -1)}
                          aria-label={`Decrease ${item.colourName} quantity`}
                        >
                          −
                        </button>
                        <span className="stepper-val">{line.quantity}</span>
                        <button
                          type="button"
                          className="stepper-btn"
                          style={{ width: 36, height: 36 }}
                          disabled={atMax}
                          onClick={() => onUpdateQty(line.productId, line.size, 1)}
                          aria-label={`Increase ${item.colourName} quantity`}
                        >
                          +
                        </button>
                      </div>
                      <span className="mono" style={{ fontWeight: 600 }}>
                        {formatBdt(item.unitPriceMinor * line.quantity)}
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {lines.length > 0 && (
        <div className="dialog-foot">
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9375rem' }}>
            <span style={{ color: 'var(--ink-muted)' }}>Subtotal</span>
            <span className="mono">{formatBdt(subtotalMinor)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
            <span style={{ color: 'var(--ink-muted)' }}>Demo delivery fee</span>
            <span className="mono">৳0</span>
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontWeight: 700,
              fontSize: '1.0625rem',
              paddingTop: 8,
              borderTop: '1px dashed var(--divider)',
            }}
          >
            <span>Total</span>
            <span className="mono">{formatBdt(subtotalMinor)}</span>
          </div>
          <button
            type="button"
            className="btn btn-citron"
            style={{ width: '100%' }}
            onClick={onCheckoutBag}
          >
            Review &amp; place order · {formatBdt(subtotalMinor)}
          </button>
        </div>
      )}
    </dialog>
  );
};
