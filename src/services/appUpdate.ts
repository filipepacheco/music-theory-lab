const CHECK_INTERVAL_MS = 30 * 60_000;

type Container = Pick<
  ServiceWorkerContainer,
  'controller' | 'addEventListener'
>;

/**
 * The offline worker serves its own copy of the app, and a new worker waits
 * until all the tabs close. This tells the page that one waits, and lets the
 * user change to it at once.
 */
export function createAppUpdate(reload: () => void) {
  let ready = false;
  let waiting: ServiceWorker | null = null;
  let accepted = false;
  const listeners = new Set<() => void>();

  function announce(worker: ServiceWorker | null) {
    waiting = worker;
    if (ready) return;
    ready = true;
    listeners.forEach((listener) => listener());
  }

  return {
    isReady: () => ready,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    apply: () => {
      accepted = true;
      // Another tab may have changed the worker already.
      if (waiting?.state === 'installed') waiting.postMessage('skip-waiting');
      else reload();
    },
    watch(registration: ServiceWorkerRegistration, container: Container) {
      // With no controller this is the first install, not an update.
      let controlled = container.controller !== null;
      if (controlled && registration.waiting) announce(registration.waiting);
      const follow = () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && controlled) announce(worker);
        });
      };
      // The browser looks for a version on each page load, so a download can
      // be running before this code starts.
      follow();
      registration.addEventListener('updatefound', follow);
      container.addEventListener('controllerchange', () => {
        if (accepted) reload();
        // Another tab accepted the update. This one may be playing, so it
        // only offers the reload.
        else if (controlled) announce(null);
        controlled = true;
      });
      const check = () => void registration.update().catch(() => {});
      window.addEventListener('focus', check);
      window.setInterval(check, CHECK_INTERVAL_MS);
    },
  };
}

export const appUpdate = createAppUpdate(() => window.location.reload());
