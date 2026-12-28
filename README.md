# Cielum

App del clima instalable, con un cielo animado que sigue el clima real. Funciona en celular, tablet y computadora.

## Stack

| Parte | Tecnología |
| --- | --- |
| Interfaz | React, TypeScript, Vite |
| Estilos | Tailwind CSS |
| Animaciones | Motion y Canvas 2D (`src/sky/scene.ts`) |
| Datos | TanStack Query y Open-Meteo |
| Mapa de lluvia, viento y temperatura | MapLibre y OpenFreeMap |
| Instalación y uso sin conexión | vite-plugin-pwa |
| Android e iPhone | Capacitor |
| Pruebas | Vitest y Playwright |
| Avisos | Web Push, funciones de Vercel y Neon (Postgres) |
| Pruebas y publicación | GitHub Actions y Vercel |

## Usarla en la computadora

Necesita Node.js 22.12 o más nuevo.

    npm install
    npm run dev

## Comandos

- `npm run build`: revisa los tipos y genera `dist/`
- `npm test`: pruebas de la lógica
- `npx playwright install chromium` (una vez) y `npm run e2e`: pruebas en el navegador, sobre la última compilación

## Publicarla

La app y los avisos corren en Vercel, con la base de datos en Neon. GitHub prueba cada cambio y Vercel publica lo que llega a `main`.

1. En [vercel.com/new](https://vercel.com/new), importá este repositorio y tocá **Deploy**. No hay que cambiar nada.
2. En el proyecto: **Storage > Create Database > Neon**, plan gratis, y conectala al proyecto. Eso agrega `DATABASE_URL`.
3. En **Settings > Environment Variables**, agregá `CRON_SECRET` con un texto largo al azar (32 letras y números o más), solo para Production.
4. En **Deployments**, abrí el último y elegí **Redeploy**.

Las tablas y las claves para firmar los avisos se crean solas. El plan gratis de Vercel es para uso personal, no comercial.

## Avisos al celular

`vercel.json` llama a `/api/check` una vez por hora. Por cada lugar elegido (hasta 10 por dispositivo) mira el pronóstico y avisa, una sola vez por episodio. Si coincide en varios lugares, llega un solo aviso:

- Tormenta o granizo, y ráfagas de 70 km/h o más: hasta 12 horas antes.
- Zonda: hasta 24 horas antes.
- Helada (2 °C o menos a 2 m; se puede apagar): hasta 16 horas antes, con la mínima y la hora.
- De 23 a 7 h, solo lo que empieza en menos de 3 horas.

Las temperaturas llevan la misma corrección que la app (medición del aeropuerto cercano y error habitual de la última semana). Si no está disponible, avisa con el pronóstico sin corregir.

Se guardan los lugares elegidos y su nombre (con 1 km de precisión) y los datos de suscripción del navegador. Se borran al desactivar los avisos.

Si en el historial de Schedules aparecen errores 502, Open-Meteo no respondió para alguna ciudad: puede pasar porque el límite gratuito es por dirección y Vercel la comparte. Se reintenta a la hora siguiente.

## Llevarla a las tiendas

    npm run build
    npm i @capacitor/android@8.7.2
    npx cap add android
    npx cap open android

Para iPhone es igual con `@capacitor/ios` e `ios`, y hace falta una Mac con Xcode. Para «Usar mi ubicación» hay que agregar el permiso de ubicación en cada proyecto nativo.

## Aviso de Zonda

Para ciudades de Cuyo, `src/lib/zonda.ts` busca en las próximas 72 horas viento del oeste con ráfagas de 40 km/h o más, humedad de 30 % o menos, y aire bastante más cálido y seco que a la misma hora de los otros días. Tiene que durar al menos dos horas. Los umbrales son propios y orientativos: conviene ajustarlos comparando con episodios reales.

## Datos

[Open-Meteo](https://open-meteo.com/), sin clave. El plan gratuito es para uso no comercial.
Los avisos salen del pronóstico y no reemplazan las alertas oficiales.
