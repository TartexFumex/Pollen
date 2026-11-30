import { expect, test } from '@playwright/test';

test.use({ locale: 'en-US' });

test.beforeEach(async ({ page }) => {
  await page.route(/storage\.googleapis\.com|tfhub\.dev|kaggle\.com/, (r) => r.abort());
});

test('an English browser gets the English app, and Settings can switch to French', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Ready to drive?' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByText('no trips yet')).toBeVisible();

  const tabs = page.getByRole('navigation', { name: 'Main navigation' });
  await tabs.getByRole('button', { name: 'Settings' }).click();
  const language = page.getByLabel('Language');
  await expect(language).toHaveValue('auto');

  // Demo trip in English.
  await page.getByLabel('Demo mode (no camera or GPS)').check();
  await page.getByLabel('Pollen’s voice').uncheck();
  await tabs.getByRole('button', { name: 'Home' }).click();
  await page.getByRole('button', { name: 'Start trip' }).click();
  const scenarios = page.getByRole('group', { name: 'Demo scenario' });
  await scenarios.getByRole('button', { name: 'Danger' }).click();
  await expect(page.getByText('Too close! Back off or I’ll sting.')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Stop trip' }).click();
  await expect(page.getByRole('heading', { name: 'Trip complete' })).toBeVisible();
  await expect(page.getByText('Demo trip (simulated).')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();

  // Switch to French: applies at once and survives a reload.
  await tabs.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Language').selectOption('fr');
  await expect(page.getByRole('heading', { name: 'Réglages' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Prêt à rouler ?' })).toBeVisible();

  // And back to following the browser.
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Réglages' }).click();
  await page.getByLabel('Langue').selectOption('auto');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
});
