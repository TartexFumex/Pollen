import { expect, test, type Page } from '@playwright/test';
import pkg from '../package.json' with { type: 'json' };

/** No detection model download during tests. */
async function blockModel(page: Page) {
  await page.route(/storage\.googleapis\.com|tfhub\.dev|kaggle\.com/, (r) => r.abort());
}

async function enableDemo(page: Page) {
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByRole('heading', { name: 'Réglages' })).toBeVisible();
  await page.getByLabel('Mode démo (sans caméra ni GPS)').check();
}

test.beforeEach(async ({ page }) => {
  await blockModel(page);
});

test('first launch: home, saved settings and empty history', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Prêt à rouler ?' })).toBeVisible();
  await expect(page.getByText('aucun trajet encore')).toBeVisible();
  await expect(page.getByText('Caméra à calibrer')).toBeVisible();

  const tabs = page.getByRole('navigation', { name: 'Navigation principale' });
  await expect(tabs.getByRole('button', { name: 'Accueil' })).toHaveAttribute('aria-current', 'page');

  await tabs.getByRole('button', { name: 'Trajets' }).click();
  await expect(page.getByRole('heading', { name: 'Pas encore de trajet' })).toBeVisible();

  await enableDemo(page);
  await page.getByLabel('Ton prénom').fill('Matthieu');
  await page.getByLabel('Voix de Pollen').uncheck();
  await expect(page.getByText('0 trajet enregistré sur ce téléphone.', { exact: false })).toBeVisible();

  // Settings survive a reload.
  await page.reload();
  await expect(page.getByText(/^(Bonjour|Bonsoir) Matthieu$/)).toBeVisible();
  await tabs.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByLabel('Mode démo (sans caméra ni GPS)')).toBeChecked();
  await expect(page.getByLabel('Voix de Pollen')).not.toBeChecked();
});

test('demo trip: red zone, summary, then history', async ({ page }) => {
  await page.goto('./');
  await enableDemo(page);
  await page.getByRole('button', { name: 'Accueil' }).click();
  await page.getByRole('button', { name: 'Démarrer le trajet' }).click();

  // Simulated driving screen.
  await expect(page.getByText('Démo', { exact: true })).toBeVisible();
  const scenarios = page.getByRole('group', { name: 'Scénario de démo' });
  await scenarios.getByRole('button', { name: 'Danger' }).click();
  await expect(scenarios.getByRole('button', { name: 'Danger' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Trop près ! Recule, sinon je pique.')).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: 'Couper la voix' }).click();
  await expect(page.getByRole('button', { name: 'Réactiver la voix' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Arrêter le trajet' }).click();

  // Trip summary.
  await expect(page.getByRole('heading', { name: 'Trajet terminé' })).toBeVisible();
  await expect(page.getByText('Trajet de démonstration (simulé).')).toBeVisible();
  await expect(page.getByText('Aucun moment trop près. Bien joué !')).toHaveCount(0);
  await page.getByRole('button', { name: 'Terminer' }).click();

  // Back home, then the trip shows up in the history.
  await expect(page.getByRole('heading', { name: 'Prêt à rouler ?' })).toBeVisible();
  await expect(page.getByText('aucun trajet encore')).toHaveCount(0);
  await page.getByRole('button', { name: 'Trajets' }).click();
  await expect(page.getByRole('heading', { name: 'Trajets', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pas encore de trajet' })).toHaveCount(0);

  // Delete a trip from its summary, undo, then delete it for good.
  const tripCard = page.locator('.trip-list .trip');
  await expect(tripCard).toHaveCount(1);
  await tripCard.click();
  await page.getByRole('button', { name: 'Supprimer ce trajet' }).click();
  await page.getByRole('button', { name: 'Garder' }).click();
  await page.getByRole('button', { name: 'Supprimer ce trajet' }).click();
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Pas encore de trajet' })).toBeVisible();
  await page.getByRole('status').getByRole('button', { name: 'Annuler' }).click();
  await expect(tripCard).toHaveCount(1);

  // The history survives a reload, then gets cleared from Settings.
  await page.reload();
  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByText(/1 trajet enregistré/)).toBeVisible();
  await page.getByRole('button', { name: "Effacer l'historique" }).click();
  await page.getByRole('button', { name: 'Effacer', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Historique effacé.' })).toBeVisible();
  await expect(page.getByText(/0 trajet enregistré/)).toBeVisible();
});

test('Settings shows the version from package.json', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByText(`Pollen v${pkg.version}`, { exact: true })).toBeVisible();
});

test('without calibration or demo mode, Start opens the guided setup first', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Démarrer le trajet' }).click();
  await expect(page.getByRole('heading', { name: 'Installation' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Continuer quand même|C’est bon, on roule/ })).toBeVisible();
  // Manual setup is still available on its own page.
  await page.getByRole('button', { name: 'Réglage manuel' }).click();
  await expect(page.getByRole('heading', { name: 'Réglage manuel' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enregistrer et démarrer' })).toBeVisible();
});
