# Cielum

App del clima instalable, con un cielo animado que sigue el clima real. Funciona en celular, tablet y computadora.

## Stack

| Parte | Tecnología |
| --- | --- |
| Interfaz | React, TypeScript, Vite |
| Estilos | Tailwind CSS |
| Animaciones | Motion y Canvas 2D (`src/sky/scene.ts`) |
| Datos | TanStack Query y Open-Meteo |
| Mapa de lluvia | MapLibre y OpenFreeMap |
| Instalación y uso sin conexión | vite-plugin-pwa |
| Android e iPhone | Capacitor |
| Pruebas | Vitest y Playwright |
| Publicación | GitHub Actions y GitHub Pages |

## Usarla en la computadora

Necesita Node.js 22.12 o más nuevo.

    npm install
    npm run dev

## Comandos

- `npm run build`: revisa los tipos y genera `dist/`
- `npm test`: pruebas de la lógica
- `npx playwright install chromium` (una vez) y `npm run e2e`: pruebas en el navegador, sobre la última compilación

## Publicarla

Mientras el repositorio sea privado, GitHub solo compila y prueba. Al hacerlo público:

1. Subí el proyecto a la rama `main` de un repositorio de GitHub.
2. En Settings > Pages > Source, elegí **GitHub Actions**.

Cada cambio en `main` se prueba y, si todo pasa, se publica.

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
