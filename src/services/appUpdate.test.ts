// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { createAppUpdate } from '@/services/appUpdate';

class Worker extends EventTarget {
  state = 'installing';
  postMessage = vi.fn();
  become(state: string) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

function setup({
  controlled = true,
  waiting = null as Worker | null,
  installing = null as Worker | null,
} = {}) {
  const reload = vi.fn();
  const update = createAppUpdate(reload);
  const registration = Object.assign(new EventTarget(), {
    waiting,
    installing,
    update: vi.fn(async () => {}),
  });
  const container = Object.assign(new EventTarget(), {
    controller: controlled ? {} : null,
  });
  update.watch(registration as never, container as never);
  return {
    update,
    reload,
    registration,
    changeController: () =>
      container.dispatchEvent(new Event('controllerchange')),
    install() {
      const worker = new Worker();
      registration.installing = worker;
      registration.dispatchEvent(new Event('updatefound'));
      worker.become('installed');
      return worker;
    },
  };
}

it('offers a downloaded version, and reloads after the worker changes', () => {
  const app = setup();
  const listener = vi.fn();
  app.update.subscribe(listener);
  const worker = app.install();
  expect(app.update.isReady()).toBe(true);
  expect(listener).toHaveBeenCalledOnce();

  app.update.apply();
  expect(worker.postMessage).toHaveBeenCalledWith('skip-waiting');
  expect(app.reload).not.toHaveBeenCalled();
  app.changeController();
  expect(app.reload).toHaveBeenCalledOnce();
});

it('offers a version that already waited when the app opened', () => {
  const waiting = new Worker();
  waiting.state = 'installed';
  expect(setup({ waiting }).update.isReady()).toBe(true);
});

it('offers a version whose download began before the app started', () => {
  const installing = new Worker();
  const app = setup({ installing });
  expect(app.update.isReady()).toBe(false);
  installing.become('installed');
  expect(app.update.isReady()).toBe(true);
});

it('says nothing on the first install', () => {
  const app = setup({ controlled: false });
  app.install();
  app.changeController();
  expect(app.update.isReady()).toBe(false);
  expect(app.reload).not.toHaveBeenCalled();
});

it('does not reload a tab when another tab accepts the update', () => {
  const app = setup();
  app.install().state = 'activated';
  app.changeController();
  expect(app.reload).not.toHaveBeenCalled();
  expect(app.update.isReady()).toBe(true);
  app.update.apply();
  expect(app.reload).toHaveBeenCalledOnce();
});

it('looks for a version when the app gets the focus', () => {
  const app = setup();
  window.dispatchEvent(new Event('focus'));
  expect(app.registration.update).toHaveBeenCalled();
});
