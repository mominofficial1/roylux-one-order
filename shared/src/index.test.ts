import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ValidationError,
  formatBdt,
  isValidEntityId,
  normalizeAndMergeLines,
  validateBeginCheckoutInput,
  validatePlaceOrderInput,
  validateStartNewCheckoutInput,
} from './index.js';

describe('@roylux/shared validation', () => {
  it('merges duplicate lines and sorts deterministically', () => {
    const lines = normalizeAndMergeLines([
      { productId: 'roylux-hoodie-forest-green', size: 'XL', quantity: 1 },
      { productId: 'roylux-hoodie-cream', size: 'M', quantity: 2 },
      { productId: 'roylux-hoodie-forest-green', size: 'XL', quantity: 2 },
    ]);
    assert.equal(lines.length, 2);
    assert.equal(lines[0]?.productId, 'roylux-hoodie-cream');
    assert.equal(lines[0]?.quantity, 2);
    assert.equal(lines[1]?.productId, 'roylux-hoodie-forest-green');
    assert.equal(lines[1]?.quantity, 3);
    assert.equal(lines[1]?.lineTotalMinor, 447000);
  });

  it('rejects unknown fields, invalid sizes, and quantity > 5', () => {
    assert.throws(
      () =>
        validateBeginCheckoutInput({
          lines: [{ productId: 'roylux-hoodie-black', size: 'M', quantity: 1 }],
          deliveryChoice: 'dhaka-sample',
          customerLabel: 'Demo Reviewer',
          totalMinor: 1,
        }),
      ValidationError,
    );

    assert.throws(
      () =>
        normalizeAndMergeLines([
          { productId: 'roylux-hoodie-black', size: 'XXL', quantity: 1 },
        ]),
      ValidationError,
    );

    assert.throws(
      () =>
        normalizeAndMergeLines([
          { productId: 'roylux-hoodie-black', size: 'M', quantity: 3 },
          { productId: 'roylux-hoodie-black', size: 'M', quantity: 3 },
        ]),
      ValidationError,
    );
  });

  it('validates placeOrder and startNewCheckout payloads', () => {
    const digest = 'a'.repeat(64);
    const place = validatePlaceOrderInput({ checkoutId: 'chk_12345678', quoteDigest: digest });
    assert.equal(place.checkoutId, 'chk_12345678');

    const next = validateStartNewCheckoutInput({
      previousConfirmedId: 'chk_12345678',
      lines: [{ productId: 'roylux-hoodie-burgundy', size: 'L', quantity: 1 }],
      deliveryChoice: 'pickup-sample',
      customerLabel: 'Ayesha Rahman (Sample)',
    });
    assert.equal(next.lines[0]?.colourName, 'Burgundy');
  });

  it('validates entity IDs and formats BDT', () => {
    assert.equal(isValidEntityId('chk_abc12345'), true);
    assert.equal(isValidEntityId('../etc/passwd'), false);
    assert.equal(formatBdt(149000), '৳1,490');
  });
});
