/**
 * Pasa sola a la versión nueva. Una app instalada puede quedar días abierta en segundo plano,
 * así que busca cambios cada vez que se vuelve a ella.
 */
export function keepUpdated() {
  const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  if (!sw) return;
  let shown = Date.now(), waiting = false;
  const installed = !!sw.controller; // en la primera visita no hay nada que reemplazar
  sw.addEventListener('controllerchange', () => {
    if (!installed || waiting) return;
    waiting = true;
    // Recién abierta, recarga enseguida; si ya la están usando, espera a que la dejen
    if (document.hidden || Date.now() - shown < 10_000) location.reload();
  });
  document.addEventListener('visibilitychange', () => {
    if (waiting) return location.reload();
    if (document.hidden) return;
    shown = Date.now();
    void sw.getRegistration().then((r) => r?.update()).catch(() => { /* sin conexión */ });
  });
}
