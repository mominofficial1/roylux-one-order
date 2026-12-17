export type HoodieSize = 'M' | 'L' | 'XL';

export type ProductId =
  | 'roylux-hoodie-cream'
  | 'roylux-hoodie-burgundy'
  | 'roylux-hoodie-forest-green'
  | 'roylux-hoodie-black';

export type DeliveryChoiceId = 'dhaka-sample' | 'chattogram-sample' | 'pickup-sample';

export type CheckoutNamespace = 'store' | 'lab';

export type CheckoutStatus = 'READY' | 'CONFIRMED' | 'SUPERSEDED';

export interface CatalogItem {
  readonly id: ProductId;
  readonly index: '01' | '02' | '03' | '04';
  readonly slug: 'cream' | 'burgundy' | 'forest-green' | 'black';
  readonly name: string;
  readonly colourName: string;
  readonly unitPriceMinor: number; // BDT poisha (149000 = ৳1,490)
  readonly sizes: readonly HoodieSize[];
  readonly swatchHex: string;
  readonly tintHex: string;
  readonly alt: string;
  readonly focalPoint: string;
}

export const CURRENCY = 'BDT' as const;
export const MINOR_UNITS_PER_TAKA = 100;
export const MAX_LINE_QUANTITY = 5;
export const MAX_TOTAL_QUANTITY = 10;

export const SIZES: readonly HoodieSize[] = ['M', 'L', 'XL'] as const;

export const CATALOG: readonly CatalogItem[] = [
  {
    id: 'roylux-hoodie-cream',
    index: '01',
    slug: 'cream',
    name: 'The Hoodie',
    colourName: 'Cream',
    unitPriceMinor: 149000,
    sizes: ['M', 'L', 'XL'],
    swatchHex: '#E9D9BE',
    tintHex: '#EEE6D8',
    alt: 'Model wearing the RoyLux Cream panelled hoodie with black shoulder trim and chest emblem',
    focalPoint: '50% 18%',
  },
  {
    id: 'roylux-hoodie-burgundy',
    index: '02',
    slug: 'burgundy',
    name: 'The Hoodie',
    colourName: 'Burgundy',
    unitPriceMinor: 149000,
    sizes: ['M', 'L', 'XL'],
    swatchHex: '#70263C',
    tintHex: '#EDDDE1',
    alt: 'Model in profile wearing the RoyLux Burgundy panelled hoodie with charcoal shoulder trim',
    focalPoint: '50% 18%',
  },
  {
    id: 'roylux-hoodie-forest-green',
    index: '03',
    slug: 'forest-green',
    name: 'The Hoodie',
    colourName: 'Forest Green',
    unitPriceMinor: 149000,
    sizes: ['M', 'L', 'XL'],
    swatchHex: '#183E32',
    tintHex: '#DBE6DE',
    alt: 'Model wearing the RoyLux Forest Green panelled hoodie with white shoulder trim and chest emblem',
    focalPoint: '50% 18%',
  },
  {
    id: 'roylux-hoodie-black',
    index: '04',
    slug: 'black',
    name: 'The Hoodie',
    colourName: 'Black',
    unitPriceMinor: 149000,
    sizes: ['M', 'L', 'XL'],
    swatchHex: '#18191A',
    tintHex: '#DFE0E2',
    alt: 'Model wearing the RoyLux Black panelled hoodie with white shoulder trim and chest emblem',
    focalPoint: '50% 16%',
  },
] as const;

export const CATALOG_BY_ID: Readonly<Record<ProductId, CatalogItem>> = {
  'roylux-hoodie-cream': CATALOG[0]!,
  'roylux-hoodie-burgundy': CATALOG[1]!,
  'roylux-hoodie-forest-green': CATALOG[2]!,
  'roylux-hoodie-black': CATALOG[3]!,
};

export interface DeliveryChoice {
  readonly id: DeliveryChoiceId;
  readonly label: string;
  readonly area: string;
  readonly feeMinor: number;
}

export const DELIVERY_CHOICES: readonly DeliveryChoice[] = [
  {
    id: 'dhaka-sample',
    label: 'Dhaka Sample Hub (Demo)',
    area: 'Dhanmondi 27, Dhaka (Sample)',
    feeMinor: 0,
  },
  {
    id: 'chattogram-sample',
    label: 'Chattogram Sample Hub (Demo)',
    area: 'GEC Circle, Chattogram (Sample)',
    feeMinor: 0,
  },
  {
    id: 'pickup-sample',
    label: 'Studio Pickup (Demo)',
    area: 'Banani Road 11, Dhaka (Sample)',
    feeMinor: 0,
  },
] as const;

export const DELIVERY_BY_ID: Readonly<Record<DeliveryChoiceId, DeliveryChoice>> = {
  'dhaka-sample': DELIVERY_CHOICES[0]!,
  'chattogram-sample': DELIVERY_CHOICES[1]!,
  'pickup-sample': DELIVERY_CHOICES[2]!,
};

export interface SampleCustomerPreset {
  readonly id: string;
  readonly name: string;
  readonly area: string;
  readonly deliveryChoice: DeliveryChoiceId;
}

export const SAMPLE_CUSTOMERS: readonly SampleCustomerPreset[] = [
  {
    id: 'sample-ayesha',
    name: 'Ayesha Rahman (Sample)',
    area: 'House 14, Road 6, Dhanmondi, Dhaka',
    deliveryChoice: 'dhaka-sample',
  },
  {
    id: 'sample-tanvir',
    name: 'Tanvir Hasan (Sample)',
    area: 'Block C, Banani, Dhaka',
    deliveryChoice: 'pickup-sample',
  },
  {
    id: 'sample-nadia',
    name: 'Nadia Karim (Sample)',
    area: 'Nasirabad Housing Society, Chattogram',
    deliveryChoice: 'chattogram-sample',
  },
] as const;

export interface SelectionLineInput {
  readonly productId: ProductId;
  readonly size: HoodieSize;
  readonly quantity: number;
}

export interface PricedLine {
  readonly productId: ProductId;
  readonly index: '01' | '02' | '03' | '04';
  readonly colourName: string;
  readonly size: HoodieSize;
  readonly quantity: number;
  readonly unitPriceMinor: number;
  readonly lineTotalMinor: number;
}

export interface BeginCheckoutInput {
  readonly lines: readonly SelectionLineInput[];
  readonly deliveryChoice: DeliveryChoiceId;
  readonly customerLabel: string;
  readonly expectedCheckoutId?: string;
}

export interface PlaceOrderInput {
  readonly checkoutId: string;
  readonly quoteDigest: string;
}

export interface StartNewCheckoutInput {
  readonly previousConfirmedId: string;
  readonly lines: readonly SelectionLineInput[];
  readonly deliveryChoice: DeliveryChoiceId;
  readonly customerLabel: string;
}

export interface CheckoutQuote {
  readonly checkoutId: string;
  readonly namespace: CheckoutNamespace;
  readonly status: CheckoutStatus;
  readonly lines: readonly PricedLine[];
  readonly totalQuantity: number;
  readonly subtotalMinor: number;
  readonly deliveryFeeMinor: number;
  readonly totalMinor: number;
  readonly currency: typeof CURRENCY;
  readonly deliveryChoice: DeliveryChoiceId;
  readonly deliveryLabel: string;
  readonly customerLabel: string;
  readonly quoteDigest: string;
  readonly version: number;
}

export interface OrderReceipt {
  readonly orderId: string;
  readonly checkoutId: string;
  readonly namespace: CheckoutNamespace;
  readonly lines: readonly PricedLine[];
  readonly totalQuantity: number;
  readonly subtotalMinor: number;
  readonly deliveryFeeMinor: number;
  readonly totalMinor: number;
  readonly currency: typeof CURRENCY;
  readonly deliveryChoice: DeliveryChoiceId;
  readonly deliveryLabel: string;
  readonly customerLabel: string;
  readonly quoteDigest: string;
  readonly createdAtIso: string;
}

export interface CheckoutStateResponse {
  readonly checkout: CheckoutQuote | null;
  readonly receipt: OrderReceipt | null;
}

export interface PlaceOrderResponse {
  readonly receipt: OrderReceipt;
  readonly replayed: boolean;
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const SIZE_ORDER: Record<HoodieSize, number> = { M: 0, L: 1, XL: 2 };

export function isValidEntityId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

export function assertAllowedKeys(
  obj: unknown,
  allowedKeys: readonly string[],
  label: string,
): asserts obj is Record<string, unknown> {
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
    throw new ValidationError(`${label} must be an object.`);
  }
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      throw new ValidationError(`Unexpected field "${key}" in ${label}.`);
    }
  }
}

export function isProductId(value: unknown): value is ProductId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(CATALOG_BY_ID, value);
}

export function isHoodieSize(value: unknown): value is HoodieSize {
  return value === 'M' || value === 'L' || value === 'XL';
}

export function isDeliveryChoiceId(value: unknown): value is DeliveryChoiceId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(DELIVERY_BY_ID, value);
}

export function normalizeCustomerLabel(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ValidationError('Customer label must be a string.');
  }
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2 || trimmed.length > 80) {
    throw new ValidationError('Sample customer label must be 2–80 characters.');
  }
  return trimmed;
}

export function normalizeAndMergeLines(rawLines: unknown): PricedLine[] {
  if (!Array.isArray(rawLines) || rawLines.length === 0) {
    throw new ValidationError('At least one hoodie selection is required.');
  }
  if (rawLines.length > 20) {
    throw new ValidationError('Too many line items in selection.');
  }

  const merged = new Map<string, { productId: ProductId; size: HoodieSize; quantity: number }>();

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    assertAllowedKeys(raw, ['productId', 'size', 'quantity'], `lines[${i}]`);

    const productId = raw.productId;
    const size = raw.size;
    const quantity = raw.quantity;

    if (!isProductId(productId)) {
      throw new ValidationError(`Invalid productId at lines[${i}].`);
    }
    const item = CATALOG_BY_ID[productId];
    if (!isHoodieSize(size) || !item.sizes.includes(size)) {
      throw new ValidationError(`Invalid size for ${productId} at lines[${i}].`);
    }
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_LINE_QUANTITY) {
      throw new ValidationError(`Quantity must be an integer between 1 and ${MAX_LINE_QUANTITY}.`);
    }

    const key = `${productId}::${size}`;
    const existing = merged.get(key);
    const nextQty = (existing?.quantity ?? 0) + quantity;
    if (nextQty > MAX_LINE_QUANTITY) {
      throw new ValidationError(`Merged quantity for ${item.colourName} (${size}) exceeds ${MAX_LINE_QUANTITY}.`);
    }
    merged.set(key, { productId, size, quantity: nextQty });
  }

  const sorted = Array.from(merged.values()).sort((a, b) => {
    if (a.productId !== b.productId) {
      return a.productId < b.productId ? -1 : 1;
    }
    return SIZE_ORDER[a.size] - SIZE_ORDER[b.size];
  });

  let totalQuantity = 0;
  const priced: PricedLine[] = sorted.map((line) => {
    totalQuantity += line.quantity;
    const item = CATALOG_BY_ID[line.productId];
    return {
      productId: line.productId,
      index: item.index,
      colourName: item.colourName,
      size: line.size,
      quantity: line.quantity,
      unitPriceMinor: item.unitPriceMinor,
      lineTotalMinor: item.unitPriceMinor * line.quantity,
    };
  });

  if (totalQuantity > MAX_TOTAL_QUANTITY) {
    throw new ValidationError(`Total quantity cannot exceed ${MAX_TOTAL_QUANTITY} hoodies.`);
  }

  return priced;
}

export function validateBeginCheckoutInput(raw: unknown): {
  lines: PricedLine[];
  deliveryChoice: DeliveryChoiceId;
  customerLabel: string;
  expectedCheckoutId?: string;
} {
  assertAllowedKeys(
    raw,
    ['lines', 'deliveryChoice', 'customerLabel', 'expectedCheckoutId'],
    'beginCheckout',
  );

  const lines = normalizeAndMergeLines(raw.lines);
  if (!isDeliveryChoiceId(raw.deliveryChoice)) {
    throw new ValidationError('Invalid delivery choice.');
  }
  const customerLabel = normalizeCustomerLabel(raw.customerLabel);

  if (raw.expectedCheckoutId !== undefined) {
    if (!isValidEntityId(raw.expectedCheckoutId)) {
      throw new ValidationError('Invalid expectedCheckoutId.');
    }
    return {
      lines,
      deliveryChoice: raw.deliveryChoice,
      customerLabel,
      expectedCheckoutId: raw.expectedCheckoutId,
    };
  }

  return {
    lines,
    deliveryChoice: raw.deliveryChoice,
    customerLabel,
  };
}

export function validatePlaceOrderInput(raw: unknown): PlaceOrderInput {
  assertAllowedKeys(raw, ['checkoutId', 'quoteDigest'], 'placeOrder');
  if (!isValidEntityId(raw.checkoutId)) {
    throw new ValidationError('Invalid checkoutId.');
  }
  if (typeof raw.quoteDigest !== 'string' || !/^[a-f0-9]{64}$/.test(raw.quoteDigest)) {
    throw new ValidationError('Invalid quoteDigest.');
  }
  return {
    checkoutId: raw.checkoutId,
    quoteDigest: raw.quoteDigest,
  };
}

export function validateStartNewCheckoutInput(raw: unknown): {
  previousConfirmedId: string;
  lines: PricedLine[];
  deliveryChoice: DeliveryChoiceId;
  customerLabel: string;
} {
  assertAllowedKeys(
    raw,
    ['previousConfirmedId', 'lines', 'deliveryChoice', 'customerLabel'],
    'startNewCheckout',
  );
  if (!isValidEntityId(raw.previousConfirmedId)) {
    throw new ValidationError('Invalid previousConfirmedId.');
  }
  const lines = normalizeAndMergeLines(raw.lines);
  if (!isDeliveryChoiceId(raw.deliveryChoice)) {
    throw new ValidationError('Invalid delivery choice.');
  }
  const customerLabel = normalizeCustomerLabel(raw.customerLabel);
  return {
    previousConfirmedId: raw.previousConfirmedId,
    lines,
    deliveryChoice: raw.deliveryChoice,
    customerLabel,
  };
}

export function canonicalQuotePayload(params: {
  namespace: CheckoutNamespace;
  lines: readonly PricedLine[];
  deliveryChoice: DeliveryChoiceId;
  customerLabel: string;
  subtotalMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  currency: typeof CURRENCY;
  version: number;
}): string {
  return JSON.stringify({
    v: params.version,
    ns: params.namespace,
    currency: params.currency,
    deliveryChoice: params.deliveryChoice,
    customerLabel: params.customerLabel,
    subtotalMinor: params.subtotalMinor,
    deliveryFeeMinor: params.deliveryFeeMinor,
    totalMinor: params.totalMinor,
    lines: params.lines.map((l) => ({
      productId: l.productId,
      size: l.size,
      quantity: l.quantity,
      unitPriceMinor: l.unitPriceMinor,
      lineTotalMinor: l.lineTotalMinor,
    })),
  });
}

export function formatBdt(amountMinor: number): string {
  const taka = Math.round(amountMinor / MINOR_UNITS_PER_TAKA);
  return `৳${taka.toLocaleString('en-US')}`;
}

export function formatDhakaTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date) + ' BST';
}
