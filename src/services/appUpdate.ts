const CHECK_INTERVAL_MS = 30 * 60_000;

// A normal navigation may already have loaded the new HTML before the
// matching worker finishes installing. Only prompt tabs running older JS.
export function createAppUpdate(reload: () => void) {
  let ready = false;
  const listeners = new Set<() => void>();
  return {
    isReady: () => ready,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    apply: reload,
    watch(
      registration: ServiceWorkerRegistration,
      container: ServiceWorkerContainer,
    ) {
      container.addEventListener('message', (event) => {
        if (
          event.source !== container.controller ||
          event.data !== 'app-outdated' ||
          ready
        )
          return;
        ready = true;
        listeners.forEach((listener) => listener());
      });
      container.addEventListener('controllerchange', () => {
        const entry = document.querySelector<HTMLScriptElement>(
          'script[type="module"][src]',
        );
        if (entry)
          container.controller?.postMessage({
            type: 'check-entry',
            url: entry.src,
          });
      });
      const check = () => void registration.update().catch(() => {});
      window.addEventListener('focus', check);
      window.addEventListener('online', check);
      window.setInterval(check, CHECK_INTERVAL_MS);
    },
  };
}

export const appUpdate = createAppUpdate(() => window.location.reload());
