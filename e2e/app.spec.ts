import { expect, test, type Page } from '@playwright/test';
import { sampleWeather } from '../src/lib/sample';

const cors = { 'access-control-allow-origin': '*' };
test.beforeEach(async ({ context, page }) => {
  const w = sampleWeather();
  await context.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: r.request().url().includes('&current=') ? { current: { temperature_2m: 18.4 } } : w.forecast, headers: cors }));
  await context.route('https://air-quality-api.open-meteo.com/**', (r) => r.fulfill({ json: w.air, headers: cors }));
  await context.route('https://geocoding-api.open-meteo.com/**', (r) => r.fulfill({ json: { results: [{ name: 'San Rafael', admin1: 'Mendoza', country: 'Argentina', latitude: -34.6, longitude: -68.3 }] }, headers: cors }));
  page.on('pageerror', (e) => { throw e; });
});
const setHour = (page: Page, h: number) => page.getByLabel('Hora del día').fill(String(h));

for (const [w, h] of [[320, 568], [390, 844], [768, 1024], [844, 390], [1440, 900], [1920, 1080]]) {
  test(`se adapta a ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Mendoza', exact: true })).toBeVisible();
    await setHour(page, 14);
    await expect(page.getByTestId('temp')).toHaveText('33°');
    const views = w < 700 ? ['Hoy', 'Datos', '10 días'] : [''];
    for (const v of views) {
      if (v) await page.getByRole('navigation').getByRole('button', { name: v }).click();
      await page.waitForTimeout(1300);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${w}${v.replace(' ', '')}.png`, fullPage: w > 320 });
    }
    if (w >= 700) for (const t of ['Todos los datos', 'Próximos 10 días']) await expect(page.getByRole('heading', { name: t })).toBeVisible();
  });
}

test('elige día, hora y capa', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await setHour(page, 20);
  await expect(page.getByText('Tormenta con granizo').first()).toBeVisible();
  await page.getByRole('button', { name: 'Viento', exact: true }).click();
  await expect(page.getByLabel('Hora del día')).toHaveAttribute('aria-valuetext', '20 h, Viento: 34 km/h');
  await page.getByRole('button', { pressed: false }).filter({ hasText: '%' }).last().click();
  await expect(page.getByTestId('when')).toHaveText('20:00');
  if (process.env.SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${process.env.SHOTS}/dia.png` }); }
});

test('busca una ciudad, la recuerda y abre sin conexión', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Ciudades' }).click();
  await page.getByLabel('Buscar otra ciudad').fill('San Raf');
  await page.getByRole('button', { name: /San Rafael/ }).click();
  const title = page.getByRole('heading', { name: 'San Rafael', exact: true });
  await expect(title).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.waitForTimeout(2500);
  await context.unrouteAll();
  await context.setOffline(true);
  await page.reload();
  await expect(title).toBeVisible();
});

test('guarda y quita ciudades', async ({ page }) => {
  await page.goto('/');
  const open = () => page.getByRole('button', { name: 'Ciudades' }).click();
  await open();
  await page.getByRole('button', { name: 'Guardar Mendoza' }).click();
  await expect(page.getByRole('button', { name: 'Mendoza 18°' })).toBeVisible();
  await page.reload();
  await open();
  await page.getByRole('button', { name: 'Quitar Mendoza de guardadas' }).click();
  await expect(page.getByRole('button', { name: 'Guardar Mendoza' })).toBeVisible();
});

test('modo oscuro', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Todos los datos' })).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(12, 21, 36)');
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}/oscuro.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.SHOTS}/oscuro-hoy.png` });
  await page.getByRole('navigation').getByRole('button', { name: 'Datos' }).click();
  await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}/oscuro-datos.png` });
  await page.getByRole('navigation').getByRole('button', { name: 'Hoy' }).click();
  await page.getByRole('button', { name: 'Ciudades' }).click();
  await page.getByRole('button', { name: 'Guardar Mendoza' }).click();
  await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.SHOTS}/oscuro-ciudades.png` });
});

test('sin conexión y sin datos guardados, avisa que son de ejemplo', async ({ page, context }) => {
  await context.route('https://*.open-meteo.com/**', (r) => r.abort());
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('datos de ejemplo', { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
});

test('se puede instalar', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  expect(installabilityErrors.filter((e) => e.errorId !== 'in-incognito')).toEqual([]);
});
