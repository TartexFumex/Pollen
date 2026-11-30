import { expect, test, type Page } from '@playwright/test';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

test.beforeEach(async ({ page }) => {
  await page.route(/storage\.googleapis\.com|tfhub\.dev|kaggle\.com/, (r) => r.abort());
});

/** Simulates Chrome's `beforeinstallprompt`; the user accepts the install. */
async function fireInstallPrompt(page: Page) {
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & Record<string, unknown>;
    e.prompt = () => {
      (window as unknown as { __prompted: boolean }).__prompted = true;
      return Promise.resolve();
    };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
}

const card = (page: Page) => page.getByRole('region', { name: 'Installer Pollen' });

test.describe('Android / Chrome', () => {
  test('nothing without a browser offer, then an Install button', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Prêt à rouler ?' })).toBeVisible();
    await expect(card(page)).toHaveCount(0);

    await fireInstallPrompt(page);
    await expect(card(page)).toBeVisible();
    await card(page).getByRole('button', { name: 'Installer' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __prompted?: boolean }).__prompted)).toBe(true);
    await expect(card(page)).toHaveCount(0);
  });

  test('"Plus tard" (not now) hides the card, even after a reload', async ({ page }) => {
    await page.goto('./');
    await fireInstallPrompt(page);
    await card(page).getByRole('button', { name: 'Plus tard' }).click();
    await expect(card(page)).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Prêt à rouler ?' })).toBeVisible();
    await fireInstallPrompt(page);
    await expect(card(page)).toHaveCount(0);
  });

  test('nothing when the app is already installed', async ({ page }) => {
    await page.addInitScript(() => {
      const orig = window.matchMedia.bind(window);
      window.matchMedia = (q: string) =>
        q.includes('display-mode: fullscreen') ? ({ ...orig(q), matches: true } as MediaQueryList) : orig(q);
    });
    await page.goto('./');
    await fireInstallPrompt(page);
    await expect(page.getByRole('heading', { name: 'Prêt à rouler ?' })).toBeVisible();
    await expect(card(page)).toHaveCount(0);
  });
});

test.describe('iPhone', () => {
  test.use({ userAgent: IPHONE_UA });

  test('explains "Share → Add to Home Screen"', async ({ page }) => {
    await page.goto('./');
    await expect(card(page)).toBeVisible();
    await expect(card(page).getByRole('button', { name: 'Installer' })).toHaveCount(0);
    await card(page).getByRole('button', { name: 'Comment faire ?' }).click();
    await expect(card(page).getByText('Partager', { exact: true })).toBeVisible();
    await expect(card(page).getByText("Sur l'écran d'accueil", { exact: true })).toBeVisible();
  });
});
