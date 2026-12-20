// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0
import { test, expect } from '@playwright/test';
test.use({ javaScriptEnabled: false });

test('legal navigation works without JavaScript and returns to beta', async ({
  page,
}) => {
  await page.goto('/beta/');
  for (const name of ['Privacy Policy', 'Terms of Use', 'Licenses']) {
    const link = page
      .getByRole('navigation', { name: 'Legal' })
      .getByRole('link', { name });
    await link.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(link).toHaveAttribute('aria-current', 'page');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole('link', { name: 'Back to preview' }).click();
    await expect(page).toHaveURL(/\/beta\/$/);
  }
});
