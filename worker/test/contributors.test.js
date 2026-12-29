import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createSqliteD1Database } from '../../server/src/d1Sqlite.js';
import { createFlywheelApp } from '../src/app.js';

const schema = await readFile(new URL('../schema.sql', import.meta.url), 'utf8');

async function setup(t, options = {}) {
  const db = createSqliteD1Database();
  t.after(() => db.close());
  const app = createFlywheelApp({
    db,
    aiVerifier: { isConfigured: () => false },
    statsCacheTtlMs: 0,
    ...options,
  });

  async function request(path, body, ctx) {
    const init = body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) };
    const response = await app.handleRequest(new Request(`https://worker.example${path}`, init), {}, ctx);
    return { status: response.status, body: await response.json() };
  }

  return {
    db,
    request,
    classify: (clientId, items = [{ tweetId: '123456', text: 'A reply' }], ctx) =>
      request('/api/v1/classify/batch', { clientId, items }, ctx),
    signal: (clientId, signal = { type: 'BLOCK_TWEET', text: 'Reported reply' }) =>
      request('/api/v1/signal', { clientId, ...signal }),
    stats: async () => (await request('/api/v1/stats')).body.contributors,
    rows: async () => (await db.prepare(
      'SELECT usage_day, client_id FROM client_activity_daily ORDER BY usage_day, client_id'
    ).all()).results,
  };
}

test('all-ALLOW, cached, blacklisted and accepted manual contributions deduplicate by Shanghai day', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T16:00:00Z') });
  const { db, classify, signal, stats, rows } = await setup(t, { skipRuntimeSchemaInit: true });
  await db.exec(schema);
  const deferred = [];
  const allow = await classify('ext-first', undefined, { waitUntil: (pending) => deferred.push(pending) });
  assert.equal(allow.status, 200);
  assert.equal(allow.body.results[0].verdict, 'ALLOW');
  assert.equal(deferred.length, 1);
  await Promise.all(deferred);
  await classify('ext-first');
  assert.equal((await signal('ext-first')).status, 200);
  assert.deepEqual(await rows(), [{ usage_day: '2026-12-02', client_id: 'ext-first' }]);

  await db.exec(`
    INSERT INTO post_decisions (tweet_id, verdict, created_at, updated_at)
    VALUES ('123456', 'ALLOW', '2026-12-01', '2026-12-01');
    INSERT INTO blacklist (handle, added_at, updated_at)
    VALUES ('blocked', '2026-12-01', '2026-12-01');
  `);
  assert.equal((await classify('ext-cached')).body.results[0].source, 'post_cache');
  assert.equal((await classify('ext-blocked', [{ handle: '@blocked' }])).body.results[0].source, 'blacklist');
  assert.equal((await signal('install-manual')).status, 200);
  assert.equal((await stats()).active7d, 4);
  t.mock.timers.setTime(Date.parse('2026-12-02T16:00:00Z'));
  assert.equal((await stats()).active7d, 4);
});

test('blacklist sync, empty or invalid contributions and placeholder IDs do not count', async (t) => {
  const { classify, request, signal, stats, rows } = await setup(t);
  await stats();
  assert.equal((await request('/api/v1/blacklist?clientId=ext-sync')).status, 200);
  assert.equal((await request('/api/v1/classify/batch', { clientId: 'ext-bad' })).status, 400);
  await classify('ext-empty', []);
  await classify('ext-invalid', [null, {}, { text: '  ', handle: '@', tweetId: '   ' },
    { tweetId: {}, displayName: 'Name', isReply: true }]);
  for (const id of [undefined, '', ' ', 'anonymous', 'ANONYMOUS', 'test-fixture', 'dev-local', 'debug-run', 'ext-test-fixture', 'bad id', {}]) {
    await classify(id);
    await signal(id);
  }
  assert.equal((await signal('ext-invalid', { type: 'BLOCK_TWEET', text: '   ' })).status, 400);
  assert.equal((await signal('ext-invalid', { type: 'UNKNOWN', handle: 'valid' })).status, 400);
  assert.deepEqual(await rows(), []);
});

test('seven complete days deduplicate across days, keep zero days and slide at Shanghai midnight', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T13:00:00Z') });
  const { db, classify, request, stats, rows } = await setup(t, { statsCacheTtlMs: 60000 });
  assert.deepEqual(await stats(), {
    active7d: 0, coverageDays: 0, coverageStartDay: '2026-12-01', asOf: '2026-12-01T13:00:00.000Z',
  });

  t.mock.timers.setTime(Date.parse('2026-12-01T16:00:00Z'));
  assert.equal((await stats()).coverageDays, 0);
  await classify('ext-oldest');
  await classify('ext-repeat');
  t.mock.timers.setTime(Date.parse('2026-12-03T16:00:00Z'));
  await classify('ext-repeat');
  await classify('ext-later');
  await db.exec("INSERT INTO ai_usage_daily VALUES ('2026-12-08', 5, 12), ('2026-12-09', 6, 14)");

  t.mock.timers.setTime(Date.parse('2026-12-08T15:59:59Z'));
  assert.equal((await stats()).coverageDays, 6);
  assert.equal((await stats()).active7d, 3);
  t.mock.timers.setTime(Date.parse('2026-12-08T16:00:00Z'));
  await classify('ext-today');
  const health = await request('/health');
  assert.equal(health.body.todayAiCalls, 5);
  assert.equal(health.body.contributors.active7d, 3);
  assert.equal(health.body.contributors.coverageDays, 7);
  assert.ok((await rows()).some((row) => row.usage_day === '2026-12-02'));

  t.mock.timers.setTime(Date.parse('2026-12-09T16:00:00Z'));
  assert.equal((await stats()).active7d, 3);
  assert.equal((await stats()).coverageDays, 7);
  await classify('ext-tomorrow');
  assert.ok((await rows()).every((row) => row.usage_day >= '2026-12-03'));
});

test('coverage reaches seven days with no contributions at all', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T13:00:00Z') });
  const { stats, rows } = await setup(t);
  assert.equal((await stats()).coverageDays, 0);
  t.mock.timers.setTime(Date.parse('2026-12-08T16:00:00Z'));
  const result = await stats();
  assert.equal(result.coverageDays, 7);
  assert.equal(result.active7d, 0);
  assert.deepEqual(await rows(), []);
});

test('unavailable contributor storage leaves health, stats, classify and signal operational', async (t) => {
  const { db, request, classify, signal } = await setup(t, { skipRuntimeSchemaInit: true });
  await db.exec(schema);
  await db.exec('DROP TABLE client_activity_daily');
  for (const path of ['/health', '/api/v1/stats']) {
    const { status, body } = await request(path);
    assert.equal(status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.contributors, null);
  }
  const classified = await classify('ext-classify');
  assert.equal(classified.status, 200);
  assert.equal(classified.body.results[0].verdict, 'ALLOW');
  assert.equal((await signal('ext-signal')).status, 200);
  assert.equal(await db.prepare('SELECT COUNT(*) AS count FROM contributor_tracking').first('count'), 0);
});
