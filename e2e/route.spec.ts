import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route(/storage\.googleapis\.com|tfhub\.dev|kaggle\.com/, (r) => r.abort());
});

test('le bilan montre le tracé du trajet, coloré par zone, et le garde dans l’historique', async ({ page }) => {
  await page.goto('./');
  const tabs = page.getByRole('navigation', { name: 'Navigation principale' });
  await tabs.getByRole('button', { name: 'Réglages' }).click();
  await page.getByLabel('Mode démo (sans caméra ni GPS)').check();
  await page.getByLabel('Voix de Pollen').uncheck();
  await tabs.getByRole('button', { name: 'Accueil' }).click();
  await page.getByRole('button', { name: 'Démarrer le trajet' }).click();

  const scenarios = page.getByRole('group', { name: 'Scénario de démo' });
  await scenarios.getByRole('button', { name: 'Sûr' }).click();
  await page.waitForTimeout(4000);
  await scenarios.getByRole('button', { name: 'Danger' }).click();
  await expect(page.getByText('Trop près ! Recule, sinon je pique.')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Arrêter le trajet' }).click();

  await expect(page.getByRole('heading', { name: 'Trajet terminé' })).toBeVisible();
  const map = page.getByRole('img', { name: /^Tracé du trajet/ });
  await expect(map).toBeVisible();
  await expect(map).toHaveAccessibleName(/en zone sûre.*en zone danger/);
  // Villes traversées, trouvées hors ligne (le mode démo roule près de Lyon).
  await expect(map).toHaveAccessibleName(/en passant par Lyon/);
  await expect(page.getByText(/^Via .*Lyon/)).toBeVisible();
  await expect(map.locator('polyline[data-zone="sur"]').first()).toBeAttached();
  await expect(map.locator('polyline[data-zone="danger"]').first()).toBeAttached();
  await expect(page.getByText(/\d m trop près$/)).toBeVisible();

  // Même tracé en rouvrant le trajet depuis l'historique, après rechargement.
  const name = await map.getAttribute('aria-label');
  await page.getByRole('button', { name: 'Terminer' }).click();
  await page.reload();
  await tabs.getByRole('button', { name: 'Trajets' }).click();
  await page.locator('button.trip').first().click();
  await expect(page.getByRole('img', { name: name! })).toBeVisible();
});
