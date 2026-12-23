// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { createAppUpdate } from '@/services/appUpdate';

function setup() {
  const reload = vi.fn();
  const update = createAppUpdate(reload);
  const registration = { update: vi.fn(async () => {}) };
  const controller = { postMessage: vi.fn() };
  const container = Object.assign(new EventTarget(), { controller });
  update.watch(registration as never, container as never);
  return {
    update,
    reload,
    registration,
    controller,
    changeController: () =>
      container.dispatchEvent(new Event('controllerchange')),
    message(data: string, source: object = controller) {
      container.dispatchEvent(
        new MessageEvent('message', { data, source: source as ServiceWorker }),
      );
    },
  };
}

it('checks the running entry on takeover and leaves current tabs alone', () => {
  const entry = document.createElement('script');
  entry.src = '/assets/index-abc.js';
  const query = vi.spyOn(document, 'querySelector').mockReturnValueOnce(entry);
  const app = setup();
  app.changeController();
  expect(app.controller.postMessage).toHaveBeenCalledWith({
    type: 'check-entry',
    url: entry.src,
  });
  query.mockRestore();
  app.message('unrelated');
  app.message('app-outdated', {});
  expect(app.update.isReady()).toBe(false);
  expect(app.reload).not.toHaveBeenCalled();
});

it('offers older tabs a reload without interrupting playback', () => {
  const app = setup();
  const listener = vi.fn();
  app.update.subscribe(listener);
  app.message('app-outdated');
  app.message('app-outdated');
  expect(app.update.isReady()).toBe(true);
  expect(listener).toHaveBeenCalledOnce();
  expect(app.reload).not.toHaveBeenCalled();
  app.update.apply();
  expect(app.reload).toHaveBeenCalledOnce();
});

it.each(['focus', 'online'])('checks for a release on %s', (event) => {
  const app = setup();
  window.dispatchEvent(new Event(event));
  expect(app.registration.update).toHaveBeenCalledOnce();
});
