import { expect, test } from '@playwright/test';

const PASSWORD = process.env.E2E_DEMO_PASSWORD ?? 'hotelia-demo';

const ACCOUNTS = [
  {
    email: 'lea@hotelia.example',
    name: 'Léa',
    role: 'Équipe',
    hotels: 1,
    feature: 'Assistant procédures (1.1)',
  },
  {
    email: 'nadia@hotelia.example',
    name: 'Nadia',
    role: 'Équipe',
    hotels: 1,
    feature: 'Assistant procédures (1.1)',
  },
  {
    email: 'marc@hotelia.example',
    name: 'Marc',
    role: 'Directeur',
    hotels: 1,
    feature: 'File de validation (6.3)',
  },
  {
    email: 'sophie@hotelia.example',
    name: 'Sophie',
    role: 'Propriétaire',
    hotels: 5,
    feature: 'Tableau de bord (4.1)',
  },
  {
    email: 'admin@hotelia.example',
    name: 'Admin',
    role: 'Administrateur',
    hotels: 12,
    feature: "Démo d'attaque (6.5)",
  },
];

for (const account of ACCOUNTS) {
  test(`${account.role} (${account.name}): sign in, keep the session on reload, sign out`, async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel('Adresse e-mail').fill(account.email);
    await page.getByLabel('Mot de passe').fill(PASSWORD);
    await page.getByRole('button', { name: 'Se connecter' }).click();

    await expect(page.getByRole('heading', { name: `Bonjour ${account.name}` })).toBeVisible();
    await expect(page.getByTestId('role')).toHaveText(account.role);
    await expect(page.getByTestId('hotels').getByRole('listitem')).toHaveCount(account.hotels);
    await expect(page.getByTestId('features')).toContainText(account.feature);

    // The access token is in memory only: a reload restores the session from the cookie.
    await page.reload();
    await expect(page.getByRole('heading', { name: `Bonjour ${account.name}` })).toBeVisible();

    await page.getByRole('button', { name: 'Se déconnecter' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
  });
}

test('a wrong password shows an error and stays on the login page', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Adresse e-mail').fill('marc@hotelia.example');
  await page.getByLabel('Mot de passe').fill('wrong-password');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  // Next.js also renders a route announcer with role="alert": target the form's alert.
  await expect(page.locator('[data-slot="alert"]')).toHaveText('E-mail ou mot de passe incorrect.');
  await expect(page).toHaveURL(/\/login$/);
});
