import { appUpdate } from '@/services/appUpdate';

export async function registerOfflineWorker(): Promise<void> {
  if (!import.meta.env.PROD || !globalThis.navigator?.serviceWorker) return;
  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
    appUpdate.watch(registration, navigator.serviceWorker);
  } catch {
    console.info('Cache offline: indisponível');
  }
}
