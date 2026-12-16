import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function shell(clients = {}) {
  const events = {};
  const assets = ['/index.html', '/assets/app.js'];
  const origin = 'https://daily.example';
  const saved = new Map();
  const removed = [];
  const cache = {
    addAll(requests) {
      for (const { url } of requests) saved.set(url, 'cached ' + url);
    },
    match(path) {
      return saved.get(path);
    },
  };
  const code = readFileSync(new URL('../src/service-worker.js', import.meta.url), 'utf8')
    .replace('__DAILY_ASSETS__', JSON.stringify(assets))
    .replace('__DAILY_VERSION__', 'daily-shell-now');
  runInNewContext(code, {
    self: {
      location: { origin },
      clients: { claim() {}, ...clients },
      addEventListener(name, listener) {
        events[name] = listener;
      },
    },
    caches: {
      open: async () => cache,
      keys: async () => ['daily-shell-old', 'daily-shell-now', 'other'],
      delete(name) {
        removed.push(name);
      },
    },
    URL,
    Request: class {
      constructor(url) {
        this.url = url;
      }
    },
    fetch: async () => {
      throw Error('offline');
    },
  });
  function request(path, mode = 'cors', method = 'GET') {
    let response;
    events.fetch({
      request: { url: new URL(path, origin).href, mode, method },
      respondWith(promise) {
        response = promise;
      },
    });
    return response;
  }
  const run = (name) => new Promise((resolve) => events[name]({ waitUntil: resolve }));
  return {
    request,
    run,
    saved,
    assets,
    removed,
    click(tag) {
      return new Promise((resolve) =>
        events.notificationclick({ notification: { tag, close() {} }, waitUntil: resolve })
      );
    },
  };
}
test('Instala solo archivos de la versión, limpia cachés anteriores y abre rutas sin red', async () => {
  const { request, run, saved, assets, removed } = shell();
  await run('install');
  assert.deepEqual([...saved.keys()], assets);
  await run('activate');
  assert.deepEqual(removed, ['daily-shell-old']);
  assert.equal(await request('/calendario', 'navigate'), 'cached /index.html');
  assert.equal(await request('/assets/app.js'), 'cached /assets/app.js');
});
test('Omite Firebase, otros orígenes, rutas internas, datos privados y escrituras', () => {
  const { request } = shell();
  assert.equal(request('https://firestore.googleapis.com/assets/app.js'), undefined);
  assert.equal(request('/__/auth/handler', 'navigate'), undefined);
  assert.equal(request('/.netlify/functions/hello', 'navigate'), undefined);
  assert.equal(request('/api/notes'), undefined);
  assert.equal(request('/index.html', 'cors', 'POST'), undefined);
});

test('abre recordatorios o enfoque desde los avisos y reutiliza ventanas sin recargarlas', async () => {
  const opened = [];
  const { click } = shell({ matchAll: async () => [], openWindow: (path) => opened.push(path) });
  await click('task-123');
  await click('focus-123');
  await click('digest-2026-12-15');
  assert.deepEqual(opened, ['/notificaciones?tipo=reminder', '/enfoque', '/notificaciones']);
  const received = [];
  let focused = 0;
  const running = shell({
    matchAll: async () => [
      {
        focus() {
          focused++;
        },
        postMessage(data) {
          received.push([data.type, data.focus, data.digest]);
        },
      },
    ],
  });
  await running.click('task-123');
  await running.click('focus-123');
  await running.click('digest-2026-12-15');
  assert.equal(focused, 3);
  assert.deepEqual(received, [
    ['daily-notice', false, false],
    ['daily-notice', true, false],
    ['daily-notice', false, true],
  ]);
});
