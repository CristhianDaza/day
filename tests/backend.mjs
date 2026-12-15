import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../netlify/functions/daily.mjs';
Object.assign(process.env, {
  VITE_OWNER_UID: 'owner',
  VITE_FIREBASE_PROJECT_ID: 'test',
  VITE_FIREBASE_API_KEY: 'dummy',
  DAILY_GITHUB_TOKEN: 'private-key-test',
  DAILY_GITHUB_REPOSITORIES: 'test/private',
  OPENAI_API_KEY: 'model-key-test',
});
const token =
  'test.' +
  Buffer.from(
    JSON.stringify({
      sub: 'owner',
      aud: 'test',
      iss: 'https://securetoken.google.com/test',
      exp: Date.now() / 1000 + 60,
    })
  ).toString('base64url') +
  '.test';
function send(payload, auth = token) {
  return handler(
    new Request('https://example.invalid/.netlify/functions/daily', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth },
      body: JSON.stringify(payload),
    })
  );
}
const identity = () => Response.json({ users: [{ localId: 'owner' }] });
test('Las funciones rechazan sesiones ausentes, inválidas o ajenas antes de llamar a los proveedores', async (t) => {
  const call = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ users: [{ localId: 'other' }] })
  );
  assert.equal((await send({ action: 'summary' }, '')).status, 401);
  assert.equal(call.mock.callCount(), 0);
  assert.equal((await send({ action: 'github', repo: 'test/private' })).status, 401);
  assert.equal(call.mock.callCount(), 1);
});
test('GitHub usa el token únicamente para los repositorios permitidos y solo devuelve metadatos', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.startsWith('https://identitytoolkit.')) return identity();
    calls.push(options);
    return Response.json([
      { number: 1, title: 'Fix', state: 'open', pull_request: {}, body: 'privado' },
    ]);
  });
  assert.equal((await send({ action: 'github', repo: '../private' })).status, 400);
  const result = await send({ action: 'github', repo: 'test/private' });
  const json = await result.json();
  assert.equal(json.rows[0].type, 'PR');
  assert.equal(json.rows[0].body, undefined);
  await send({ action: 'github', repo: 'test/public' });
  assert.equal(calls[0].headers.Authorization, 'Bearer private-key-test');
  assert.equal(calls[1].headers.Authorization, undefined);
});
test('El resumen limita el texto, descarta campos externos y permite revisar acciones', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.startsWith('https://identitytoolkit.')) return identity();
    const input = JSON.parse(options.body);
    assert.equal(input.store, false);
    assert.equal(input.input, 'Apuntes');
    assert.ok(!options.body.includes('No enviar'));
    return Response.json({
      output: [
        {
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({ summary: 'Resumen', actions: ['Revisar', ''] }),
            },
          ],
        },
      ],
    });
  });
  assert.equal((await send({ action: 'summary', notes: 'a'.repeat(16001) })).status, 400);
  const response = await send({ action: 'summary', notes: 'Apuntes', secret: 'No enviar' });
  assert.deepEqual(await response.json(), { summary: 'Resumen', actions: ['Revisar'] });
});
