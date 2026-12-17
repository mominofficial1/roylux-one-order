import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CATALOG,
  CATALOG_BY_ID,
  MAX_LINE_QUANTITY,
  SIZES,
  formatBdt,
  type CatalogItem,
  type HoodieSize,
  type ProductId,
} from '@roylux/shared';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from '../components/Icons';
import { ProductImage, decodeHoodieImage } from '../components/ProductImage';

interface StorefrontPageProps {
  selectedId: ProductId;
  selectedSize: HoodieSize;
  quantity: number;
  bagButtonRef: React.RefObject<HTMLButtonElement | null>;
  onSelectProduct: (id: ProductId) => void;
  onSelectSize: (size: HoodieSize) => void;
  onChangeQty: (qty: number) => void;
  onAddToBag: () => void;
  onOrderNow: () => void;
}

export const StorefrontPage: React.FC<StorefrontPageProps> = ({
  selectedId,
  selectedSize,
  quantity,
  bagButtonRef,
  onSelectProduct,
  onSelectSize,
  onChangeQty,
  onAddToBag,
  onOrderNow,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const activeItem = CATALOG_BY_ID[selectedId];
  const activeIdx = CATALOG.findIndex((c) => c.id === selectedId);

  const [addedFeedback, setAddedFeedback] = useState(false);
  const [flyThumb, setFlyThumb] = useState<{
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    slug: CatalogItem['slug'];
    key: number;
  } | null>(null);

  const addGuardRef = useRef(false);
  const addBtnRef = useRef<HTMLButtonElement>(null);
  const controlsRef = useRef<HTMLElement>(null);
  const touchStartX = useRef<number | null>(null);

  // Sync CSS custom properties for active swatch & tint
  useEffect(() => {
    document.documentElement.style.setProperty('--bg-tint', activeItem.tintHex);
    document.documentElement.style.setProperty('--swatch-active', activeItem.swatchHex);
  }, [activeItem]);

  // Preload & decode adjacent colourways for instant switching
  useEffect(() => {
    const nextItem = CATALOG[(activeIdx + 1) % CATALOG.length];
    const prevItem = CATALOG[(activeIdx - 1 + CATALOG.length) % CATALOG.length];
    if (nextItem) void decodeHoodieImage(nextItem.slug);
    if (prevItem) void decodeHoodieImage(prevItem.slug);
  }, [activeIdx]);

  const switchByOffset = (offset: number) => {
    const next = CATALOG[(activeIdx + offset + CATALOG.length) % CATALOG.length];
    if (next) {
      void decodeHoodieImage(next.slug).then(() => onSelectProduct(next.id));
    }
  };

  const handleAddClick = () => {
    if (addGuardRef.current) return;
    addGuardRef.current = true;
    setTimeout(() => {
      addGuardRef.current = false;
    }, 320);

    onAddToBag();
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 1200);

    if (!prefersReducedMotion && addBtnRef.current && bagButtonRef.current) {
      const fromRect = addBtnRef.current.getBoundingClientRect();
      const toRect = bagButtonRef.current.getBoundingClientRect();
      setFlyThumb({
        fromX: fromRect.left + fromRect.width / 2 - 24,
        fromY: fromRect.top - 12,
        toX: toRect.left + toRect.width / 2 - 24,
        toY: toRect.top + toRect.height / 2 - 24,
        slug: activeItem.slug,
        key: Date.now(),
      });
    }
  };

  const handleHeroKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      switchByOffset(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      switchByOffset(-1);
    }
  };

  return (
    <main className="canvas">
      <section className="product-stage" aria-label="Featured hoodie">
        <div className="stage-media">
          <div
            className="hero-frame"
            tabIndex={0}
            aria-label={`${activeItem.colourName} hoodie showcase. Use left or right arrow keys to switch colourway.`}
            onKeyDown={handleHeroKeyDown}
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null) return;
              const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
              const delta = endX - touchStartX.current;
              touchStartX.current = null;
              if (Math.abs(delta) > 40) {
                switchByOffset(delta < 0 ? 1 : -1);
              }
            }}
          >
            <div className="hero-margin-tag">
              <span className="hero-stitch-dot" />
              <span>INDEX {activeItem.index}</span>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeItem.id}
                style={{ width: '100%', height: '100%' }}
                initial={
                  prefersReducedMotion
                    ? false
                    : { opacity: 0.25, clipPath: 'inset(0 0 8% 0)' }
                }
                animate={{ opacity: 1, clipPath: 'inset(0 0 0% 0)' }}
                exit={prefersReducedMotion ? undefined : { opacity: 0.2 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: 'easeOut' }}
              >
                <ProductImage
                  item={activeItem}
                  variant="hero"
                  eager={activeItem.slug === 'forest-green'}
                  className="hero-img"
                />
              </motion.div>
            </AnimatePresence>

            <div className="hero-nav-controls">
              <button
                type="button"
                className="hero-arrow-btn"
                onClick={() => switchByOffset(-1)}
                aria-label="Previous colourway"
              >
                <ChevronLeftIcon />
              </button>
              <button
                type="button"
                className="hero-arrow-btn"
                onClick={() => switchByOffset(1)}
                aria-label="Next colourway"
              >
                <ChevronRightIcon />
              </button>
            </div>
          </div>

          <div className="thumb-strip" role="group" aria-label="Colourway thumbnails">
            {CATALOG.map((item) => {
              const isSelected = item.id === selectedId;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="thumb-btn"
                  aria-pressed={isSelected}
                  onClick={() => onSelectProduct(item.id)}
                >
                  <ProductImage item={item} variant="thumb" className="thumb-img" />
                  <span className="thumb-meta">
                    <span className="thumb-idx">{item.index}</span>
                    <span className="thumb-name">{item.colourName}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <aside ref={controlsRef} className="stage-controls" aria-label="Product options">
          <div className="label-index-row">
            <span className="index-kicker" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <picture>
                <source srcSet="/images/roylux-crown-dark.webp" type="image/webp" />
                <img src="/images/roylux-crown-dark.png" alt="" width={18} height={18} className="crown-mark" />
              </picture>
              <span>RoyLux / {activeItem.index}</span>
            </span>
            <span className="demo-notice">Demo store · No payment</span>
          </div>

          <h1 className="product-title">{activeItem.name}</h1>

          <div className="price-colour-row">
            <span className="selected-colour-name">{activeItem.colourName}</span>
            <span className="product-price">{formatBdt(activeItem.unitPriceMinor)}</span>
          </div>

          <div className="control-group" role="radiogroup" aria-label="Colour">
            <div className="control-label">
              <span>Colour</span>
              <span className="mono">{activeItem.index} / 04</span>
            </div>
            <div className="swatch-grid">
              {CATALOG.map((item) => {
                const checked = item.id === selectedId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    className="swatch-chip"
                    onClick={() => onSelectProduct(item.id)}
                  >
                    <span
                      className="swatch-dot"
                      style={{
                        backgroundColor: item.swatchHex,
                        color: item.slug === 'cream' ? '#171A18' : '#F7F4EC',
                      }}
                    >
                      {checked && <CheckIcon size={12} />}
                    </span>
                    <span>{item.colourName}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="control-group" role="radiogroup" aria-label="Size">
            <div className="control-label">
              <span>Size (Sample)</span>
              <span className="mono">{selectedSize}</span>
            </div>
            <div className="size-row">
              {SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  role="radio"
                  aria-checked={selectedSize === size}
                  className="size-btn"
                  onClick={() => onSelectSize(size)}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <div className="qty-row">
            <span className="control-label" style={{ margin: 0 }}>
              Quantity
            </span>
            <div className="stepper">
              <button
                type="button"
                className="stepper-btn"
                disabled={quantity <= 1}
                onClick={() => onChangeQty(Math.max(1, quantity - 1))}
                aria-label="Decrease quantity"
              >
                −
              </button>
              <span className="stepper-val">{quantity}</span>
              <button
                type="button"
                className="stepper-btn"
                disabled={quantity >= MAX_LINE_QUANTITY}
                onClick={() => onChangeQty(Math.min(MAX_LINE_QUANTITY, quantity + 1))}
                aria-label="Increase quantity"
              >
                +
              </button>
            </div>
          </div>

          <div className="action-stack">
            <button
              ref={addBtnRef}
              type="button"
              className="btn btn-secondary"
              onClick={handleAddClick}
            >
              {addedFeedback ? 'Added ✓' : 'Add to bag'}
            </button>
            <button
              type="button"
              className="btn btn-citron"
              onClick={onOrderNow}
            >
              Order now · {formatBdt(activeItem.unitPriceMinor * quantity)}
            </button>
          </div>
        </aside>
      </section>

      <section id="collection" className="collection-section" aria-labelledby="collection-heading">
        <div className="section-header">
          <h2 id="collection-heading" className="section-title">
            All four colours
          </h2>
          <span className="mono" style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
            01 — 04
          </span>
        </div>

        <div className="collection-grid">
          {CATALOG.map((item) => {
            const current = item.id === selectedId;
            return (
              <button
                key={item.id}
                type="button"
                className="colour-tile"
                aria-current={current ? 'true' : undefined}
                onClick={() => {
                  onSelectProduct(item.id);
                  controlsRef.current?.scrollIntoView({
                    behavior: prefersReducedMotion ? 'auto' : 'smooth',
                    block: 'nearest',
                  });
                }}
              >
                <div className="colour-tile-media">
                  <ProductImage item={item} variant="tile" />
                </div>
                <div className="colour-tile-body">
                  <span className="colour-tile-name">{item.colourName}</span>
                  <span className="colour-tile-idx">{item.index}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Mobile sticky bottom purchase bar */}
      <div className="mobile-sticky-bar">
        <div className="mobile-sticky-meta">
          <span className="mobile-sticky-title">
            {activeItem.index} · {activeItem.colourName} ({selectedSize})
          </span>
          <span className="mobile-sticky-price">
            {formatBdt(activeItem.unitPriceMinor * quantity)} · Demo
          </span>
        </div>
        <button
          type="button"
          className="btn btn-citron"
          style={{ minHeight: 44, padding: '0 16px' }}
          onClick={onOrderNow}
        >
          Order now
        </button>
      </div>

      {flyThumb && (
        <motion.img
          key={flyThumb.key}
          src={`/images/thumb-${flyThumb.slug}.jpg`}
          alt=""
          className="fly-thumb"
          initial={{ x: flyThumb.fromX, y: flyThumb.fromY, scale: 1, opacity: 1 }}
          animate={{ x: flyThumb.toX, y: flyThumb.toY, scale: 0.45, opacity: 0.2 }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          onAnimationComplete={() => setFlyThumb(null)}
        />
      )}
    </main>
  );
};
