import { expect, test, type Page } from '@playwright/test';
import { sampleWeather } from '../src/lib/sample';

// Una tormenta que cruza la zona de oeste a este y llega al centro a la hora 6
const storm = (url: string) => {
  const p = new URL(url).searchParams, lat = p.get('latitude')!.split(',').map(Number), lon = p.get('longitude')!.split(',').map(Number), n = lat.length, start = Math.floor(Date.now() / 36e5) * 3600;
  const flat = (v: number) => Array<number>(24).fill(v), all = lat.map((a, i) => ({ hourly: { time: Array.from({ length: 24 }, (_, h) => start + h * 3600), precipitation: Array.from({ length: 24 }, (_, h) => { const x = lon[(n - 1) / 2] - 4 + h * 0.6, y = lat[(n - 1) / 2] + 0.4; return +(14 * Math.exp(-(((lon[i] - x) / 0.75) ** 2) - ((a - y) / 0.9) ** 2)).toFixed(1); }), temperature_2m: Array.from({ length: 24 }, (_, h) => 24 + 6 * Math.sin(h / 4) + (lon[i] - lon[(n - 1) / 2]) * 2), wind_speed_10m: Array.from({ length: 24 }, (_, h) => 12 + h + (a - lat[(n - 1) / 2]) * 4), wind_direction_10m: Array.from({ length: 24 }, (_, h) => 270 + 25 * Math.sin(lon[i] * 1.3 + h / 3)) } }));
  // Un solo punto: el lugar elegido
  return n === 1 ? { utc_offset_seconds: -10800, hourly: { ...all[0].hourly, precipitation_probability: flat(40), apparent_temperature: flat(26), relative_humidity_2m: flat(Math.round(Math.abs(lat[0]))), wind_gusts_10m: flat(50) } } : all;
};
// La misma jornada para todas, cada ciudad 4° más fría que la anterior; la última, con otra hora local
const comparison = (url: string) => {
  const { forecast: f } = sampleWeather(), n = new URL(url).searchParams.get('latitude')!.split(',').length, day = <T,>(v: T[]) => v.slice(0, 24);
  return Array.from({ length: n }, (_, i) => ({
    utc_offset_seconds: i === 3 ? 3600 : -10800, current: { time: `${f.daily.time[0]}T14:00`, temperature_2m: 33 - i * 4 },
    hourly: { time: day(f.hourly.time), temperature_2m: day(f.hourly.temperature_2m).map((t) => t! - i * 4), precipitation_probability: day(f.hourly.precipitation_probability).map((p) => Math.min(100, p! * (1 + i / 3))), wind_speed_10m: day(f.hourly.wind_speed_10m).map((w) => w! + i * 3) },
    daily: { temperature_2m_max: [34 - i * 4], temperature_2m_min: [19 - i * 4], precipitation_probability_max: [70 - i * 15], wind_speed_10m_max: [34 + i * 3], uv_index_max: [11 - i] },
  }));
};
type Reply = { hourly?: Record<string, unknown[]> };
const answer = (url: string): unknown => {
  const n = new URL(url).searchParams.get('latitude')!.split(',').length, one = { hourly: { temperature_2m: [18.4] } };
  const now = Math.floor(Date.now() / 36e5) * 3600;
  const base: Reply | Reply[] = url.includes('past_hours') ? { hourly: { time: [-3, -2, -1, 0, 1].map((h) => now + h * 3600), temperature_2m: Array(5).fill(29), dew_point_2m: Array(5).fill(8) } }
    : /forecast_hours=1&/.test(url) ? (n === 1 ? one : Array<Reply>(n).fill(one))
      : url.includes('forecast_days=1&') ? comparison(url) as unknown as Reply[] : url.includes('forecast_hours') ? storm(url) as unknown as Reply : sampleWeather().forecast as unknown as Reply;
  const models = new URL(url).searchParams.get('models')?.split(',');
  if (!models) return base;
  // Cada modelo se aparta un poco; el valor del medio queda igual al de base
  const spread = [-1.4, -0.8, -0.3, 0.4, 0.9, 1.6];
  const split = (b: Reply): Reply => ({ hourly: Object.fromEntries(models.flatMap((m, k) => Object.entries(b.hourly!).map(([key, v]) => [`${key}_${m}`, v.map((x) => (typeof x === 'number' && key.startsWith('temperature') ? x + spread[k] : x))]))) });
  return Array.isArray(base) ? base.map(split) : split(base);
};
const cors = { 'access-control-allow-origin': '*' };
test.beforeEach(async ({ context, page }) => {
  const w = sampleWeather();
  await context.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ json: { version: 8, sources: { tierra: { type: 'geojson', data: { type: 'Polygon', coordinates: [[[-90, -60], [-66, -60], [-66, -10], [-90, -10], [-90, -60]]] } } }, layers: [{ id: 'fondo', type: 'background', paint: { 'background-color': r.request().url().endsWith('dark') ? '#1b2433' : '#e8ecef' } }, { id: 'tierra', type: 'fill', source: 'tierra', paint: { 'fill-color': '#b0b8bf' } }] }, headers: cors }));
  await context.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: answer(r.request().url()), headers: cors }));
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
    const views = w < 700 ? ['Hoy', 'Datos', '10 días', 'Mapa'] : [''];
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
  await page.getByRole('button', { name: 'Viento', exact: true }).first().click();
  await expect(page.getByLabel('Hora del día')).toHaveAttribute('aria-valuetext', /20 h, Viento: 34\skm\/h/);
  await page.getByRole('button', { pressed: false }).filter({ hasText: '%' }).last().click();
  await expect(page.getByTestId('when')).toHaveText('20:00');
  if (process.env.SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${process.env.SHOTS}/dia.png` }); }
});

test('busca una ciudad, la recuerda y abre sin conexión', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Lugares' }).click();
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

test('guarda lugares con nombre y los abre con un toque', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -33.0312, longitude: -68.8791 });
  for (const [w, h] of [[320, 568], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/'); await page.evaluate(() => localStorage.clear()); await page.reload();
    const open = () => page.getByRole('button', { name: 'Lugares', exact: true }).click(), title = page.locator('h1'), chips = page.getByRole('group', { name: 'Lugares guardados' });
    await open();
    await page.getByRole('dialog').getByRole('button', { name: 'Guardar Mendoza' }).click();
    await page.getByRole('button', { name: 'Usar mi ubicación' }).click();
    await expect(title).toHaveText('Mi ubicación');
    await open();
    await page.getByRole('dialog').getByRole('button', { name: 'Guardar tu ubicación' }).click();
    await page.getByRole('button', { name: 'Casa' }).click();
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Quitar Casa de guardados' })).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar' }).click();
    await expect(title).toHaveText('Casa');
    await chips.getByRole('button', { name: /Mendoza/ }).click();
    await expect(title).toHaveText('Mendoza');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    if (process.env.SHOTS) { await page.waitForTimeout(1800); await page.screenshot({ path: `${process.env.SHOTS}/guardados${w}.png` }); }
    // También desde el mapa
    if (w < 700) await page.getByRole('navigation').getByRole('button', { name: 'Mapa' }).click(); else await page.getByRole('heading', { name: 'Mapa del tiempo' }).scrollIntoViewIfNeeded();
    const card = page.getByRole('region', { name: 'Datos del lugar elegido' });
    await expect(card).toBeVisible();
    await page.getByRole('button', { name: /Buscar un lugar en el mapa/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^Casa/ }).click();
    await expect(card.getByRole('heading', { name: 'Casa' })).toBeVisible();
    await page.waitForTimeout(1800);
    await expect(page.getByRole('button', { name: 'Ver Casa en el mapa' })).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/mapa-guardados${w}.png` });
    await card.getByRole('button', { name: 'Quitar Casa de guardados' }).click();
    await expect(page.getByRole('button', { name: 'Ver Casa en el mapa' })).toHaveCount(0);
  }
});

test('combina pronósticos y corrige con la estación cercana', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const read = async () => Number((await page.getByTestId('temp').textContent())!.replace('°', ''));
  await page.waitForTimeout(1200);
  const before = await read();
  await context.route('**/api/observation*', (r) => r.fulfill({ json: { observation: { name: 'Mendoza/Plumerillo', lat: -32.832, lon: -68.793, elevation: 709, time: Math.floor(Date.now() / 1000) - 600, temp: 34, dew: 8 } } }));
  await page.reload();
  await page.waitForTimeout(1500);
  const after = await read(); // midió 5° más que lo previsto
  expect(after - before).toBeGreaterThanOrEqual(3); expect(after - before).toBeLessThanOrEqual(5);
  await page.getByRole('navigation').getByRole('button', { name: 'Datos' }).click();
  const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Confianza del pronóstico' }) }).last();
  await expect(panel.getByText('6 pronósticos')).toBeVisible();
  await expect(panel.getByText(/medición de Mendoza\/Plumerillo, a 7 km: 34°/)).toBeVisible();
  await panel.scrollIntoViewIfNeeded();
  if (process.env.SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.SHOTS}/confianza.png` }); }
});

test('avisa el Zonda en Cuyo y no en otras regiones', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByText(/^Posible Zonda el \w+ de 13 a 20\sh$/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Posible viento Zonda' })).toBeVisible();
  await page.evaluate(() => localStorage.setItem('cielum.city', JSON.stringify({ name: 'Buenos Aires', lat: -34.6, lon: -58.4 })));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Buenos Aires', exact: true })).toBeVisible();
  await expect(page.getByText(/Zonda/)).toHaveCount(0);
});

test('muestra cómo avanza la lluvia', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: 'Mapa' }).click();
  await expect(page.getByText(/La lluvia llega a Mendoza cerca de las \d+\sh/)).toBeVisible();
  const time = page.getByTestId('map-time'), before = await time.textContent();
  await page.getByRole('button', { name: 'Ver las próximas horas' }).click();
  await expect(time).not.toHaveText(before!);
  await page.getByRole('button', { name: 'Pausar' }).click();
  await page.getByLabel('Hora del mapa').fill('6');
  await page.waitForTimeout(800);
  // La tormenta tiene que verse de verdad sobre el mapa, no solo en el texto
  const shot = await page.locator('.maplibregl-canvas').screenshot();
  const colored = await page.evaluate(async (b64) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!; c.drawImage(img, 0, 0);
    const d = c.getImageData(0, 0, img.width, img.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 60) n++;
    return n / (d.length / 4);
  }, shot.toString('base64'));
  expect(colored).toBeGreaterThan(0.03);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lluvia.png` });
});

test('el mapa muestra viento en movimiento y temperatura', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: 'Mapa' }).click();
  const group = page.getByRole('group', { name: 'Qué mostrar en el mapa' }), ink = () => page.getByTestId('streams').evaluate((c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0, sum = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) { n++; sum = (sum * 31 + i) % 1e9; } return { n, sum }; });
  await group.getByRole('button', { name: 'Viento' }).click();
  await expect(page.getByText(/Viento más fuerte en Mendoza: 35\skm\/h/)).toBeVisible();
  await page.waitForTimeout(1200);
  const a = await ink(); await page.waitForTimeout(300); const b = await ink();
  expect(a.n).toBeGreaterThan(500);
  expect(b.sum).not.toBe(a.sum);
  // El fondo se dibuja en segundo plano (como las rutas y ciudades reales): la mitad oeste es más oscura
  await group.getByRole('button', { name: 'Lluvia' }).click();
  await page.waitForTimeout(500);
  const shot = await page.locator('.maplibregl-canvas').screenshot();
  const land = await page.evaluate(async (b64) => { const i = new Image(); i.src = `data:image/png;base64,${b64}`; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }).getContext('2d')!; c.drawImage(i, 0, 0); return c.getImageData(20, i.height - 60, 1, 1).data[0]; }, shot.toString('base64'));
  expect(Math.abs(land - 0xb0)).toBeLessThan(6);
  if (process.env.SHOTS) for (const n of ['Viento', 'Temperatura']) { await group.getByRole('button', { name: n }).click(); await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}/mapa-${n}.png` }); }
  await group.getByRole('button', { name: 'Temperatura' }).click();
  await expect(page.getByTestId('map-value')).toHaveText('24°');
});

test('en el mapa usa la ubicación del dispositivo, busca lugares y toca puntos', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -33.0312, longitude: -68.8791, accuracy: 18 });
  const grids: string[] = []; page.on('request', (r) => { if (r.url().includes('forecast_hours') && /latitude=[^&]*(,|%2C)/.test(r.url())) grids.push(r.url()); });
  for (const [w, h] of [[320, 568], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/'); await page.evaluate(() => localStorage.clear()); await page.reload();
    if (w < 700) await page.getByRole('navigation').getByRole('button', { name: 'Mapa' }).click(); else await page.getByRole('heading', { name: 'Mapa del tiempo' }).scrollIntoViewIfNeeded();
    const card = page.getByRole('region', { name: 'Datos del lugar elegido' });
    await expect(card.getByRole('heading', { name: 'Mendoza' })).toBeVisible();
    await expect(page.getByTestId('map-value')).toBeVisible();
    await page.waitForTimeout(500);
    const before = grids.length;
    await page.getByRole('button', { name: 'Ir a mi ubicación' }).click();
    await expect(card.getByRole('heading', { name: 'Mi ubicación' })).toBeVisible();
    await expect(card.getByText('Precisión de 18 m')).toBeVisible();
    await expect(page.locator('.me-pin')).toBeVisible();
    await page.waitForTimeout(1900);
    expect(grids.length).toBe(before); // está cerca: no vuelve a pedir toda la zona
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ubicacion${w}.png` });
    await page.locator('.maplibregl-canvas').click({ position: { x: 60, y: 260 } });
    await expect(card.getByRole('heading', { name: 'Punto elegido' })).toBeVisible();
    await page.getByRole('button', { name: /Buscar un lugar en el mapa/ }).click();
    await page.getByLabel('Nombre del lugar').fill('San Raf');
    await page.getByRole('button', { name: /San Rafael/ }).click();
    await expect(card.getByRole('heading', { name: 'San Rafael' })).toBeVisible();
    await card.getByRole('button', { name: 'Volver a Mendoza' }).click();
    await expect(card.getByRole('heading', { name: 'Mendoza' })).toBeVisible();
    await page.getByRole('button', { name: 'Ir a mi ubicación' }).click();
    await card.getByRole('button', { name: 'Usar en toda la app' }).click();
    await expect(card.getByRole('button', { name: 'Usar en toda la app' })).toHaveCount(0);
    if (w < 700) await page.getByRole('navigation').getByRole('button', { name: 'Hoy' }).click();
    await expect(page.locator('h1')).toHaveText('Mi ubicación');
  }
});

test('amplía el mapa, regula la velocidad y mueve la barra a mano', async ({ page }) => {
  const hourNow = async () => Number(await page.getByLabel('Hora del mapa').inputValue());
  for (const [w, h] of [[320, 568], [390, 844], [844, 390], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    if (w < 700) await page.getByRole('navigation').getByRole('button', { name: 'Mapa' }).click(); else await page.getByRole('heading', { name: 'Mapa del tiempo' }).scrollIntoViewIfNeeded();
    await expect(page.getByTestId('map-time')).toBeVisible();
    await page.getByRole('button', { name: 'Ver en pantalla completa' }).click();
    await page.waitForTimeout(500);
    const box = (await page.locator('.maplibregl-canvas').boundingBox())!;
    expect(box.width).toBe(w); expect(box.height).toBeGreaterThan(h * 0.38);
    const bar = (await page.getByLabel('Hora del mapa').boundingBox())!;
    expect(bar.y + bar.height).toBeLessThanOrEqual(h);
    // Arrastrar con el dedo o el mouse, también mientras avanza
    await page.getByRole('button', { name: 'Ver las próximas horas' }).click();
    await page.mouse.move(bar.x + bar.width * 0.2, bar.y + bar.height / 2); await page.mouse.down(); await page.mouse.move(bar.x + bar.width * 0.5, bar.y + bar.height / 2, { steps: 4 });
    const a = await hourNow(); await page.waitForTimeout(300); expect(await hourNow()).toBe(a); expect(Math.abs(a - 11.5)).toBeLessThan(1);
    await page.mouse.up(); await page.waitForTimeout(400); expect(await hourNow()).toBeGreaterThan(a);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/completo${w}.png` });
    await page.getByRole('button', { name: 'Pausar' }).click();
    if (w === 390) await page.goBack(); else if (w === 1440) await page.keyboard.press('Escape'); else await page.getByRole('button', { name: 'Salir de pantalla completa' }).click();
    await expect(page.getByRole('button', { name: 'Ver en pantalla completa' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Datos del lugar elegido' })).toBeVisible();
  }
  const run = async (speed: string) => { await page.getByRole('button', { name: speed, exact: true }).click(); await page.getByLabel('Hora del mapa').fill('0'); await page.getByRole('button', { name: 'Ver las próximas horas' }).click(); await page.waitForTimeout(1500); await page.getByRole('button', { name: 'Pausar' }).click(); return hourNow(); };
  const slow = await run('Velocidad 0,5'), fast = await run('Velocidad 2');
  expect(fast / slow).toBeGreaterThan(2.5);
});

test('si la ubicación está bloqueada, explica qué hacer', async ({ page }) => {
  await page.addInitScript(() => { navigator.geolocation.getCurrentPosition = (_, fail) => fail?.({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: 'Mapa' }).click();
  await page.getByRole('button', { name: 'Ir a mi ubicación' }).click();
  await expect(page.getByRole('alert')).toContainText('La ubicación está bloqueada');
});

test('sin servidor de avisos, no muestra la campana', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Lugares' })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByRole('button', { name: /avisos/i })).toHaveCount(0);
});

test('activa, cambia de ciudad y desactiva los avisos', async ({ page, context }) => {
  const calls: { method: string; body: { cities?: { name: string }[]; frost?: boolean; endpoint?: string } }[] = [];
  await context.route('**/api/key', (r) => r.fulfill({ json: { key: 'clave' } }));
  await context.route('**/api/subscribe', (r) => { calls.push({ method: r.request().method(), body: r.request().postDataJSON() }); return r.fulfill({ json: { ok: true } }); });
  // El navegador de pruebas no llega al servicio de avisos de Google: se simula esa parte
  await page.addInitScript(() => {
    let on = localStorage.getItem('falso') === '1';
    const set = (v: boolean) => { on = v; localStorage.setItem('falso', v ? '1' : '0'); };
    const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => { set(false); return true; } };
    PushManager.prototype.getSubscription = async () => (on ? sub : null) as unknown as PushSubscription;
    PushManager.prototype.subscribe = async () => { set(true); return sub as unknown as PushSubscription; };
    Notification.requestPermission = async () => 'granted';
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
  });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.getByRole('button', { name: 'Activar avisos' }).click();
  if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/avisos.png` }); }
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Activar avisos' }).click();
  await expect(page.getByText('Activos para Mendoza')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByRole('button', { name: 'Lugares' }).click();
  await dialog.getByRole('button', { name: 'Guardar Mendoza' }).click();
  await page.getByLabel('Buscar otra ciudad').fill('San Raf');
  await page.getByRole('button', { name: /San Rafael/ }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Avisos activados' }).click();
  await expect(dialog.getByRole('button', { name: 'Guardar cambios' })).toHaveCount(0);
  await dialog.getByLabel('San Rafael').check();
  await dialog.getByLabel(/puede helar/).uncheck();
  if (process.env.SHOTS) { await page.waitForTimeout(500); await page.setViewportSize({ width: 320, height: 760 }); await page.screenshot({ path: `${process.env.SHOTS}/avisos2.png` }); }
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Activos en 2 lugares')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Guardar cambios' })).toHaveCount(0);
  await dialog.getByLabel('Mendoza').uncheck(); await dialog.getByLabel('San Rafael').uncheck();
  await expect(dialog.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Desactivar avisos' }).click();
  await expect(dialog.getByRole('button', { name: 'Activar avisos' })).toBeVisible();
  expect(calls.map((c) => `${c.method} ${c.body.cities?.map((x) => x.name).join('+') ?? c.body.endpoint} ${c.body.frost ?? ''}`)).toEqual(['POST Mendoza true', 'POST San Rafael+Mendoza false', 'DELETE https://fcm.googleapis.com/fcm/send/x ']);
});

test('muestra el aviso que llega con la app instalada', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['notifications']);
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  // Se anota lo que se pide mostrar: el navegador reducido que usa GitHub no guarda las notificaciones
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(() => {
    const seen: string[] = []; Object.assign(self, { seen });
    ServiceWorkerRegistration.prototype.showNotification = async (title, options) => { seen.push(`${title} | ${options?.body} | ${options?.tag}`); };
  });
  const cdp = await context.newCDPSession(page);
  const id = new Promise<string>((ok) => cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations: [r] }) => r && ok(r.registrationId)));
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: baseURL!, registrationId: await id, data: JSON.stringify({ title: 'Posible viento Zonda', body: 'Mendoza: hoy', tag: 'zonda:1' }) });
  await expect.poll(() => worker.evaluate(() => (self as unknown as { seen: string[] }).seen)).toEqual(['Posible viento Zonda | Mendoza: hoy | zonda:1']);
});

test('cambia las unidades en toda la app y las recuerda', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await setHour(page, 14);
  await expect(page.getByTestId('temp')).toHaveText('33°');
  await page.getByRole('button', { name: '°F' }).click();
  await page.getByRole('button', { name: 'm/s' }).click();
  await expect(page.getByTestId('temp')).toHaveText('91°');
  await expect(page.getByText('km/h', { exact: false })).toHaveCount(1); // solo el botón para volver
  await page.reload();
  await setHour(page, 14);
  await expect(page.getByTestId('temp')).toHaveText('91°');
  await page.getByRole('button', { name: 'Viento', exact: true }).first().click();
  await expect(page.getByLabel('Hora del día')).toHaveAttribute('aria-valuetext', /4,4\sm\/s/);
  if (process.env.SHOTS) { await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.SHOTS}/unidades.png` }); }
});

test('compara ciudades guardadas', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cielum.saved', JSON.stringify([['Mendoza', -32.8908, -68.8272], ['San Rafael', -34.6, -68.3], ['Buenos Aires', -34.6, -58.4], ['Madrid', 40.4, -3.7], ['Ushuaia', -54.8, -68.3]].map(([name, lat, lon]) => ({ name, lat, lon })))));
  for (const [w, h, dark] of [[320, 568, 0], [390, 844, 1], [1440, 900, 0]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    await page.goto('/');
    await page.getByRole('button', { name: 'Lugares' }).click();
    await page.getByRole('button', { name: 'Comparar ciudades' }).click();
    const box = page.getByRole('dialog', { name: 'Comparar ciudades' });
    await expect(box.getByText('19° · 33° · 34°')).toBeVisible();
    await expect(box.getByText('Cada ciudad se muestra en su propia hora local.')).toBeVisible();
    expect(await box.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
    await expect(box.getByRole('button', { name: 'Ushuaia' })).toBeDisabled();
    await box.getByRole('button', { name: 'Lluvia' }).click();
    await box.getByLabel('Hora para comparar').fill('20');
    await expect(box.getByLabel('Hora para comparar')).toHaveAttribute('aria-valuetext', /Mendoza: 70 %, San Rafael: 93 %/);
    if (process.env.SHOTS) { await box.getByRole('button', { name: 'Temperatura' }).click(); await page.waitForTimeout(900); await page.screenshot({ path: `${process.env.SHOTS}/comparar${w}.png` }); }
    await box.getByRole('button', { name: 'Madrid' }).click();
    await box.getByRole('button', { name: 'Ushuaia' }).click();
    await expect(box.getByLabel('Hora para comparar')).toHaveAttribute('aria-valuetext', /Ushuaia/);
  }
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
  await page.getByRole('button', { name: 'Lugares' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar Mendoza' }).click();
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

test('si faltan los otros modelos lo dice, y sigue mostrando el pronóstico', async ({ page, context }) => {
  await context.route(/api\.open-meteo\.com.*models=/, (r) => r.fulfill({ status: 400, json: { error: true }, headers: { 'access-control-allow-origin': '*' } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByTestId('temp')).toHaveText(/\d+°/);
  await page.getByRole('navigation').getByRole('button', { name: 'Datos' }).click();
  await expect(page.getByText('Ahora no podemos comparar los modelos', { exact: false })).toBeVisible();
});

test('la app abierta pasa sola a la versión nueva', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.reload();
  await page.evaluate(() => { (window as unknown as { old: boolean }).old = true; });
  await page.evaluate(() => { navigator.serviceWorker.dispatchEvent(new Event('controllerchange')); }).catch(() => { /* recarga */ });
  await expect.poll(() => page.evaluate(() => (window as unknown as { old?: boolean }).old ?? false).catch(() => true)).toBe(false);
  await expect(page.getByTestId('temp')).toHaveText(/\d+°/);
});

test('encuentra San Carlos de Mendoza entre cien, con provincia y con más resultados', async ({ page, context }) => {
  const many = Array.from({ length: 30 }, (_, i) => ({ name: 'San Carlos', admin1: `Región ${i}`, country: 'Filipinas', latitude: 5 + i / 2, longitude: 120, population: 90_000 }));
  await context.route('https://geocoding-api.open-meteo.com/**', (r) => {
    const q = new URL(r.request().url()).searchParams, results = q.get('name')!.toLowerCase() === 'san carlos' ? [...many, { name: 'San Carlos', admin1: 'Provincia de Mendoza', country: 'Argentina', latitude: -33.77, longitude: -69.04, population: 13_678 }].slice(0, Number(q.get('count'))) : [];
    return r.fulfill({ json: { results }, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Lugares', exact: true }).click();
  const box = page.getByRole('searchbox'), found = page.getByRole('dialog').getByRole('button', { name: /^San Carlos/ });
  await box.fill('San Carlos');
  await expect(found).toHaveCount(10);
  await expect(found.first()).toContainText('Provincia de Mendoza, Argentina');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/busqueda.png` });
  await page.getByRole('button', { name: /Ver más lugares/ }).click();
  await expect(found).toHaveCount(31);
  for (const text of ['San Carlos, mendoza', 'san carlos Mendoza']) { await box.fill(text); await expect(found).toHaveCount(1); }
  await found.click();
  await expect(page.locator('h1')).toHaveText('San Carlos');
});

test('muestra la helada en la portada y en los datos', async ({ page, context }) => {
  const cold = sampleWeather().forecast;
  cold.hourly.temperature_2m = cold.hourly.time.map((t) => (Number(t.slice(11, 13)) === 6 ? -2 : Number(t.slice(11, 13)) < 9 ? 1 : 12));
  await context.route(/api\.open-meteo\.com.*forecast_days=10/, (r) => (r.request().url().includes('models=') ? r.fulfill({ status: 400, json: {}, headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ json: cold, headers: { 'access-control-allow-origin': '*' } })));
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/');
  await expect(page.getByText(/Posible helada: [-−]2° (hoy|mañana) a las 6/)).toBeVisible();
  await page.getByRole('navigation').getByRole('button', { name: 'Datos' }).click();
  await expect(page.getByRole('heading', { name: 'Posible helada' })).toBeVisible();
  if (process.env.SHOTS) { await page.getByRole('heading', { name: 'Posible helada' }).scrollIntoViewIfNeeded(); await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.SHOTS}/helada.png` }); }
});

test('muestra cuánto acierta y corrige el error habitual', async ({ page, context }) => {
  const cors = { 'access-control-allow-origin': '*' }, now = Math.floor(Date.now() / 36e5) * 3600, times = Array.from({ length: 192 }, (_, i) => now - (180 - i) * 3600), real = (t: number) => 25 + 8 * Math.sin((t / 86400) * 2 * Math.PI);
  await context.route('**/api/observation*', (r) => r.fulfill({ json: { observation: { id: 'SAME', name: 'Mendoza/Plumerillo', lat: -32.832, lon: -68.793, elevation: 709, time: now, temp: 29, dew: 8 } } }));
  await context.route('**/api/history*', (r) => r.fulfill({ json: { readings: times.slice(0, 168).map((t) => [t, real(t)]) } }));
  // Todos los modelos pronostican de más, cada uno distinto
  await context.route('https://previous-runs-api.open-meteo.com/**', (r) => { const ids = new URL(r.request().url()).searchParams.get('models')!.split(','); return r.fulfill({ json: { hourly: { time: times, ...Object.fromEntries(ids.map((m, k) => [`temperature_2m_previous_day1_${m}`, times.map((t, i) => real(t) + 1.2 + k * 0.4 + Math.sin(i * 7 + k))])) } }, headers: cors }); });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: 'Datos' }).click();
  await expect(page.getByText(/Le erra por 0,\d° en promedio/)).toBeVisible();
  await expect(page.getByText(/les resta su error habitual/)).toBeVisible();
  await page.waitForTimeout(700); // termina de entrar la pestaña
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  if (process.env.SHOTS) { await page.getByRole('heading', { name: 'Cuánto acierta' }).evaluate((e) => e.scrollIntoView({ block: 'start' })); await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.SHOTS}/acierto.png` }); }
});
