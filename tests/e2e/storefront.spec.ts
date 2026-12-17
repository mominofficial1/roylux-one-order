import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { name: 'mobile-360', width: 360, height: 740 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'desktop-1440', width: 1440, height: 900 },
];

for (const vp of VIEWPORTS) {
  test(`layout, images, and zero overflow at ${vp.name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'The Hoodie' })).toBeVisible();
    await expect(page.getByText('RoyLux / 03')).toBeVisible();
    await expect(page.getByText('Developed by Momin')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // Verify hero image loaded cleanly with 1:1 aspect ratio
    const heroBox = await page.evaluate(() => {
      const img = document.querySelector<HTMLImageElement>('img.hero-img');
      const frame = document.querySelector<HTMLElement>('.hero-frame');
      const rect = frame?.getBoundingClientRect();
      return {
        loaded: Boolean(img && img.complete && img.naturalWidth > 0),
        width: rect?.width ?? 0,
        height: rect?.height ?? 0,
      };
    });
    expect(heroBox.loaded).toBe(true);
    expect(Math.abs(heroBox.width - heroBox.height)).toBeLessThanOrEqual(2);

    // Switch colourway to Burgundy 02
    await page.getByRole('radio', { name: /Burgundy/i }).click();
    await expect(page.getByText('RoyLux / 02')).toBeVisible();

    // Capture screenshots at desktop and mobile
    if (vp.width === 1440 || vp.width === 390) {
      await page.getByRole('radio', { name: /Forest Green/i }).click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(350);
      await page.screenshot({
        path: `docs/screenshots/${vp.name}.png`,
        fullPage: false,
      });
    }

    expect(errors).toEqual([]);
  });
}

test('keyboard navigation, reduced motion, bag drawer, and /proof route refresh', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  // Empty bag opens and closes with Escape
  await page.getByRole('button', { name: /Open bag/i }).click();
  await expect(page.getByText(/Your bag is empty/i)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText(/Your bag is empty/i)).toBeHidden();

  // Add to bag updates count once
  await page.getByRole('button', { name: /Add to bag/i }).click();
  await expect(page.getByRole('button', { name: /Open bag with 1 item/i })).toBeVisible();

  // Navigate to /proof, reload directly, and use browser back navigation
  await page.getByRole('link', { name: /Test duplicate protection/i }).click();
  await expect(page.getByRole('heading', { name: /Can you make it order twice\?/i })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: /Can you make it order twice\?/i })).toBeVisible();
  await expect(page.getByText('Developed by Momin')).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('heading', { name: 'The Hoodie' })).toBeVisible();
});

test('offline guard, delayed response, refresh recovery, and /proof lab burst', async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.goto('/');

  // Order now for Forest Green size L qty 2
  await page.getByRole('button', { name: 'Increase quantity' }).click();
  await page.getByRole('button', { name: /Order now/i }).first().click();

  await expect(page.getByRole('heading', { name: 'Review Demo Order' })).toBeVisible();

  // Offline before any send blocks submission
  await context.setOffline(true);
  await expect(page.getByText(/You’re offline\. We’ll check when you reconnect\./i)).toBeVisible();
  await expect(page.getByRole('button', { name: /Place demo order/i })).toBeDisabled();
  await context.setOffline(false);

  // Place demo order
  await page.getByRole('button', { name: /Place demo order/i }).click();

  const receipt = page.getByTestId('order-receipt');
  await expect(receipt).toBeVisible({ timeout: 15000 });
  const orderId = (await receipt.locator('.receipt-seal .mono').textContent())?.trim();
  expect(orderId).toMatch(/^RLX-/);

  // Refresh recovers the same order
  await page.reload();
  await page.getByRole('button', { name: /Order now/i }).first().click();
  await expect(page.getByText(orderId!)).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: 'Done' }).click();

  // Proof lab: Send 10 at once + Try a real second purchase
  await page.getByRole('link', { name: /Test duplicate protection/i }).click();
  await expect(page.getByText(/Lab checkout ready/i)).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: 'Send 10 at once' }).click();
  await expect(page.getByText('PASS · 10 calls → 1 durable order')).toBeVisible({ timeout: 20000 });

  await page.waitForTimeout(4200);
  await page.getByRole('button', { name: 'Try a real second purchase' }).click();
  await expect(page.getByText(/Order 2:/i)).toBeVisible({ timeout: 15000 });
});
