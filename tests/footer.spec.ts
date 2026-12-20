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

test('license credits keep the spaces around their links', async ({ page }) => {
  await page.goto('/beta/licenses/');
  const text = await page.locator('main').innerText();
  for (const phrase of [
    'Local inference uses @aiaiaiai/webllm and WebLLM, both under Apache 2.0.',
    'The site is built with Astro under the MIT license.',
    'The scene uses Three.js under the MIT license.',
    'Geist Sans by Vercel, under the SIL Open Font License 1.1.',
    'Llama 3.2 is licensed under the Llama 3.2 Community License',
  ]) {
    expect(text.replace(/\s+/g, ' ')).toContain(phrase);
  }
});
