import type { HoodieSize, ProductId } from '@roylux/shared';

const PENDING_KEY = 'roylux:pending:v1';
const LAB_PENDING_KEY = 'roylux:lab:pending:v1';
const BAG_KEY = 'roylux:bag:v1';

export interface PendingCheckoutMarker {
  readonly version: 1;
  readonly uid: string;
  readonly checkoutId: string;
  readonly quoteDigest: string;
  readonly source: 'bag' | 'order-now';
  readonly updatedAt: number;
}

export interface BagLine {
  readonly productId: ProductId;
  readonly size: HoodieSize;
  readonly quantity: number;
}

export function readPendingMarker(isLab = false): PendingCheckoutMarker | null {
  try {
    const raw = window.localStorage.getItem(isLab ? LAB_PENDING_KEY : PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingCheckoutMarker>;
    if (
      parsed.version !== 1 ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.checkoutId !== 'string' ||
      typeof parsed.quoteDigest !== 'string'
    ) {
      return null;
    }
    return parsed as PendingCheckoutMarker;
  } catch {
    return null;
  }
}

export function writePendingMarker(marker: PendingCheckoutMarker, isLab = false): void {
  try {
    window.localStorage.setItem(isLab ? LAB_PENDING_KEY : PENDING_KEY, JSON.stringify(marker));
  } catch {
    // Ignore storage quota errors; server pointer remains authoritative.
  }
}

export function clearPendingMarker(isLab = false): void {
  try {
    window.localStorage.removeItem(isLab ? LAB_PENDING_KEY : PENDING_KEY);
  } catch {
    // Ignore
  }
}

export function readBag(): BagLine[] {
  try {
    const raw = window.localStorage.getItem(BAG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is BagLine =>
        typeof x === 'object' &&
        x !== null &&
        typeof x.productId === 'string' &&
        (x.size === 'M' || x.size === 'L' || x.size === 'XL') &&
        typeof x.quantity === 'number' &&
        Number.isInteger(x.quantity) &&
        x.quantity >= 1 &&
        x.quantity <= 5,
    );
  } catch {
    return [];
  }
}

export function writeBag(lines: readonly BagLine[]): void {
  try {
    window.localStorage.setItem(BAG_KEY, JSON.stringify(lines));
  } catch {
    // Ignore
  }
}

export function broadcastCheckoutSync(type: 'updated' | 'confirmed'): void {
  try {
    const channel = new BroadcastChannel('roylux-checkout-sync');
    channel.postMessage({ type, at: Date.now() });
    channel.close();
  } catch {
    // BroadcastChannel unavailable in older browsers; storage event still fires.
  }
}
