import { expect, test, type Page } from '@playwright/test';

/** Pas de téléchargement du modèle de détection pendant les tests. */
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

test('premier lancement : accueil, réglages enregistrés et historique vide', async ({ page }) => {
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

  // Les réglages survivent au rechargement.
  await page.reload();
  await expect(page.getByText(/^(Bonjour|Bonsoir) Matthieu$/)).toBeVisible();
  await tabs.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByLabel('Mode démo (sans caméra ni GPS)')).toBeChecked();
  await expect(page.getByLabel('Voix de Pollen')).not.toBeChecked();
});

test('trajet en mode démo : zone rouge, bilan puis historique', async ({ page }) => {
  await page.goto('./');
  await enableDemo(page);
  await page.getByRole('button', { name: 'Accueil' }).click();
  await page.getByRole('button', { name: 'Démarrer le trajet' }).click();

  // Écran de conduite simulé.
  await expect(page.getByText('Démo', { exact: true })).toBeVisible();
  const scenarios = page.getByRole('group', { name: 'Scénario de démo' });
  await scenarios.getByRole('button', { name: 'Danger' }).click();
  await expect(scenarios.getByRole('button', { name: 'Danger' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Trop près ! Recule, sinon je pique.')).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: 'Couper la voix' }).click();
  await expect(page.getByRole('button', { name: 'Réactiver la voix' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Arrêter le trajet' }).click();

  // Bilan.
  await expect(page.getByRole('heading', { name: 'Trajet terminé' })).toBeVisible();
  await expect(page.getByText('Trajet de démonstration (simulé).')).toBeVisible();
  await expect(page.getByText('Aucun moment trop près. Bien joué !')).toHaveCount(0);
  await page.getByRole('button', { name: 'Terminer' }).click();

  // Retour à l'accueil, puis le trajet apparaît dans l'historique.
  await expect(page.getByRole('heading', { name: 'Prêt à rouler ?' })).toBeVisible();
  await expect(page.getByText('aucun trajet encore')).toHaveCount(0);
  await page.getByRole('button', { name: 'Trajets' }).click();
  await expect(page.getByRole('heading', { name: 'Trajets', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pas encore de trajet' })).toHaveCount(0);

  // Supprimer un trajet depuis son bilan, annuler, puis supprimer pour de bon.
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

  // L'historique se garde au rechargement, puis s'efface depuis les réglages.
  await page.reload();
  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByText(/1 trajet enregistré/)).toBeVisible();
  await page.getByRole('button', { name: "Effacer l'historique" }).click();
  await page.getByRole('button', { name: 'Effacer', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Historique effacé.' })).toBeVisible();
  await expect(page.getByText(/0 trajet enregistré/)).toBeVisible();
});

test('sans calibrage ni mode démo, Démarrer ouvre d’abord l’installation guidée', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Démarrer le trajet' }).click();
  await expect(page.getByRole('heading', { name: 'Installation' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Continuer quand même|C’est bon, on roule/ })).toBeVisible();
  // Le réglage manuel reste accessible sur sa page dédiée.
  await page.getByRole('button', { name: 'Réglage manuel' }).click();
  await expect(page.getByRole('heading', { name: 'Réglage manuel' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enregistrer et démarrer' })).toBeVisible();
});
