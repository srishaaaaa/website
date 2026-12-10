import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../config.js';
import { createDb, migrate } from '../db/index.js';
import { seed } from '../db/seed.js';
import { createApp } from '../app.js';

const cfg = loadConfig({ NODE_ENV: 'test', JWT_SECRET: 'test-secret-test-secret-123456', PGLITE_DIR: 'memory', ADMIN_EMAIL: 'owner@test.dev', ADMIN_PASSWORD: 'OwnerPass123!' });
let db, server, base;
function client() {
  const jar = new Map();
  return async (method, path, body) => {
    const r = await fetch(base + path, { method, body: body && JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'dhanya', Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const [k, v] = kv.split('='); v ? jar.set(k, v) : jar.delete(k) }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
before(async () => { db = await createDb(cfg); await migrate(db, () => {}); await seed(db, cfg, () => {}); server = createApp({ db, cfg }).listen(0); base = `http://localhost:${server.address().port}/api` });
after(async () => { server.close(); await db.close() });

test('subscribers: staff see the footer sign-ups and can remove one; visitors cannot read the list', async () => {
  const visitor = client();
  assert.equal((await visitor('POST', '/newsletter', { email: 'reader@test.dev', consent: true })).body.status, 'subscribed');
  assert.equal((await visitor('GET', '/admin/subscribers')).status, 401);
  const o = client(); await o('POST', '/auth/login', { email: 'owner@test.dev', password: 'OwnerPass123!' });
  const list = (await o('GET', '/admin/subscribers')).body;
  const me = list.find(s => s.email === 'reader@test.dev');
  assert.ok(me?.consented_at);
  assert.equal((await o('DELETE', '/admin/subscribers/' + me.id)).status, 200);
  assert.ok(!(await o('GET', '/admin/subscribers')).body.some(s => s.id === me.id));
  assert.equal((await o('DELETE', '/admin/subscribers/' + me.id)).status, 404);
});
