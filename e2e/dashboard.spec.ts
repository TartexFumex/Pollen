import { expect, test } from '@playwright/test';

test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

test('guided setup: the dashboard area is adjustable and remembered', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Démarrer le trajet' }).click();
  const slider = page.getByLabel(/Tableau de bord visible/);
  await expect(slider).toHaveValue('0');
  await expect(page.getByText('Zone ignorée')).toHaveCount(0);
  // The fake camera opens and the focus check reaches a conclusion.
  await expect(page.getByText(/Mise au point (verrouillée|automatique)|ne laisse pas régler la mise au point/)).toBeVisible();

  await slider.fill('25');
  await expect(page.getByText('Zone ignorée')).toBeVisible();
  // The preview must keep its height: the shaded area is set by looking at it.
  expect((await page.locator('.setup-view').boundingBox())!.height).toBeGreaterThan(150);
  await page.reload();
  await page.getByRole('button', { name: 'Démarrer le trajet' }).click();
  await expect(slider).toHaveValue('25');
});
