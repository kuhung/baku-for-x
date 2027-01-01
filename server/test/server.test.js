import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../src/index.js';
import { AiVerifier } from '../../worker/src/aiVerifier.js';

function createTempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anti-slop-flywheel-'));
  return path.join(dir, 'flywheel.sqlite');
}

async function startTestServer(options = {}) {
  const dbFile = options.dbFile ?? createTempDbPath();
  const app = createAppServer({ reportQuorum: 2, ...options, dbFile });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    ...app,
    baseUrl,
    close: async () => {
      await new Promise((resolve) => app.server.close(resolve));
      app.db.close();
    },
  };
}

test('GET /health and GET /api/v1/stats return two-tier flywheel configuration and counts', async () => {
  const srv = await startTestServer({
    reportQuorum: 2,
    escalationThreshold: 3,
    aiDailyItemLimit: 4000,
    aiVerifier: new AiVerifier({ apiKey: '' }),
  });
  try {
    const health = await (await fetch(`${srv.baseUrl}/health`)).json();
    assert.equal(health.ok, true);
    assert.equal(health.service, 'anti-slop-flywheel');
    assert.equal(health.aiConfigured, false);
    assert.equal(health.reportQuorum, 2);
    assert.equal(health.escalationThreshold, 3);
    assert.equal(health.aiDailyItemLimit, 4000);
    assert.equal(health.blacklistCount, 0);
    assert.equal(health.slopPostCount, 0);
    assert.equal(health.cachedPostCount, 0);

    const stats = await (await fetch(`${srv.baseUrl}/api/v1/stats`)).json();
    assert.equal(stats.ok, true);
    assert.equal(stats.sampleCount, 0);
    assert.equal(stats.todayAiCalls, 0);
    assert.equal(stats.todayAiItems, 0);
  } finally {
    await srv.close();
  }
});

test('Gemini Decision 1 batch classify evaluates multiple posts in 1 request, caches post_decisions, and escalates repeat offenders at threshold 3', async () => {
  let aiCalls = 0;
  const mockGemini = new AiVerifier({
    geminiKey: 'gm-test-key',
    fetchImpl: async (url, init) => {
      aiCalls += 1;
      assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/decisions');
      assert.equal(init.headers['x-goog-api-key'], 'gm-test-key');
      const body = JSON.parse(init.body);
      assert.equal(body.model, 'gemini-decision-2');
      assert.ok(typeof body.input === 'string' && body.input.includes('[0]'));
      assert.ok(typeof body.questions?.p_0_slop?.criteria?.true_description === 'string');
      if (aiCalls === 1) {
        assert.ok(body.input.includes('SharedParentPost (@focal_op): New Gemini Decision model benchmarked'));
        assert.ok(body.input.includes('VerifiedBlue: yes'));
      }

      const answers = {};
      for (const qKey of Object.keys(body.questions)) {
        if (qKey.endsWith('_slop')) {
          const idx = Number(qKey.split('_')[1]);
          const isClean = body.input.includes(`[${idx}] Handle: @alice_dev`);
          answers[qKey] = { type: 'noul', noul: isClean ? 0.04 : 0.92, confidence: 0.95 };
        }
      }
      return new Response(JSON.stringify({ answers }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  const srv = await startTestServer({
    escalationThreshold: 3,
    aiVerifier: mockGemini,
  });

  try {
    // Batch 1: 2 slop posts from @repeat_bot + 1 clean post from @alice_dev -> 1 single AI request
    const b1 = await (
      await fetch(`${srv.baseUrl}/api/v1/classify/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            {
              tweetId: '100001',
              handle: 'repeat_bot',
              isReply: true,
              isVerified: true,
              parentHandle: 'focal_op',
              parentText: 'New Gemini Decision model benchmarked',
              text: 'Comment FREE for AI prompts!',
            },
            { tweetId: '100002', handle: 'repeat_bot', isReply: true, text: 'Drop your ETH wallet to claim!' },
            { tweetId: '100003', handle: 'alice_dev', isReply: true, text: 'Debugging D1 SQLite indexes today.' },
          ],
        }),
      })
    ).json();

    assert.equal(aiCalls, 1);
    assert.equal(b1.results[0].verdict, 'SLOP');
    assert.equal(b1.results[0].scope, 'TWEET');
    assert.equal(b1.results[0].slopProb, 0.92);
    assert.equal(b1.results[1].verdict, 'SLOP');
    assert.equal(b1.results[1].scope, 'TWEET');
    assert.equal(b1.results[2].verdict, 'ALLOW');

    // Ring-buffer decision_logs recorded all 3 AI-evaluated items with context
    const logRows = await srv.db.prepare('SELECT handle, is_reply, is_verified, verdict, slop_prob, parent_excerpt FROM decision_logs ORDER BY id ASC').all();
    assert.equal(logRows.results.length, 3);
    assert.equal(logRows.results[0].is_reply, 1);
    assert.equal(logRows.results[0].is_verified, 1);
    assert.equal(logRows.results[0].slop_prob, 0.92);
    assert.ok(logRows.results[0].parent_excerpt.includes('New Gemini Decision model'));

    const retained = await srv.db.prepare('SELECT text_excerpt, parent_excerpt FROM post_decisions WHERE tweet_id = ?').bind('100001').first();
    assert.equal(retained.text_excerpt, 'Comment FREE for AI prompts!');
    assert.equal(retained.parent_excerpt, 'New Gemini Decision model benchmarked');

    // Batch 2: Resending the exact same tweetIds hits post_cache with 0 AI calls
    const b2 = await (
      await fetch(`${srv.baseUrl}/api/v1/classify/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            { tweetId: '100001', handle: 'repeat_bot', text: 'Comment FREE for AI prompts!' },
            { tweetId: '100003', handle: 'alice_dev', text: 'Debugging D1 SQLite indexes today.' },
          ],
        }),
      })
    ).json();
    assert.equal(aiCalls, 1);
    assert.equal(b2.results[0].source, 'post_cache');
    assert.equal(b2.results[0].verdict, 'SLOP');
    assert.equal(b2.results[1].source, 'post_cache');
    assert.equal(b2.results[1].verdict, 'ALLOW');

    // Batch 3: 3rd slop post from @repeat_bot triggers L1 -> L2 escalation into blacklist
    await fetch(`${srv.baseUrl}/api/v1/classify/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ tweetId: '100004', handle: 'repeat_bot', text: 'Like + RT + Follow for $GEM!' }],
      }),
    });
    assert.equal(aiCalls, 2);

    const bl = await (await fetch(`${srv.baseUrl}/api/v1/blacklist`)).json();
    assert.equal(bl.accounts.length, 1);
    assert.equal(bl.accounts[0].handle, 'repeat_bot');
    assert.equal(bl.accounts[0].source, 'post_escalation');

    // Batch 4: New post from @repeat_bot now hits L2 blacklist directly without calling AI
    const b4 = await (
      await fetch(`${srv.baseUrl}/api/v1/classify/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ tweetId: '100005', handle: 'repeat_bot', text: 'Good morning!' }],
        }),
      })
    ).json();
    assert.equal(aiCalls, 2);
    assert.equal(b4.results[0].verdict, 'SLOP');
    assert.equal(b4.results[0].scope, 'ACCOUNT');
    assert.equal(b4.results[0].source, 'blacklist');
  } finally {
    await srv.close();
  }
});

test('Single-reporter BLOCK_ACCOUNT aggregates historical samples for Gemini Decision, and downgrades occasional noisy author to L1', async () => {
  const capturedInputs = [];
  const mockGemini = new AiVerifier({
    geminiKey: 'gm-test-key',
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      capturedInputs.push(body.input);
      const isDedicatedBot = body.input.includes('@dedicated_bot');
      return new Response(
        JSON.stringify({
          answers: {
            is_slop_account: {
              type: 'noul',
              noul: isDedicatedBot ? 0.93 : 0.25,
              confidence: 0.92,
            },
            post_is_slop: {
              type: 'noul',
              noul: 0.88,
              confidence: 0.9,
            },
            account_severity: {
              type: 'score',
              score: isDedicatedBot ? 2.8 : 1.0,
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  const srv = await startTestServer({
    reportQuorum: 2,
    aiVerifier: mockGemini,
  });

  try {
    // Prior single-tweet report builds sample history for @dedicated_bot
    await fetch(`${srv.baseUrl}/api/v1/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'BLOCK_TWEET',
        handle: 'dedicated_bot',
        tweetId: '200001',
        text: 'Comment AI for my Notion template',
        clientId: 'user-a',
      }),
    });

    // 1st account report on @dedicated_bot -> pulls historical samples + promotes to blacklist
    const accRes = await (
      await fetch(`${srv.baseUrl}/api/v1/signal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'BLOCK_ACCOUNT',
          handle: 'dedicated_bot',
          tweetId: '200002',
          text: 'Drop your ETH wallet now!',
          clientId: 'user-a',
        }),
      })
    ).json();
    assert.equal(accRes.ok, true);
    assert.equal(accRes.blacklisted, true);
    assert.equal(accRes.aiVerified, true);
    assert.ok(capturedInputs.some((inp) => inp.includes('Comment AI for my Notion template')));

    // 1st account report on @noisy_human -> account NOT blacklisted, but noisy post IS saved in L1 post_decisions
    const humanRes = await (
      await fetch(`${srv.baseUrl}/api/v1/signal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'BLOCK_ACCOUNT',
          handle: 'noisy_human',
          tweetId: '200003',
          text: 'One clickbait post today',
          clientId: 'user-a',
        }),
      })
    ).json();
    assert.equal(humanRes.blacklisted, false);
    assert.equal(humanRes.postSlop, true);

    const batchCheck = await (
      await fetch(`${srv.baseUrl}/api/v1/classify/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            { tweetId: '200003', handle: 'noisy_human', text: 'One clickbait post today' },
            { tweetId: '200004', handle: 'noisy_human', text: 'Normal engineering writeup' },
          ],
        }),
      })
    ).json();
    assert.equal(batchCheck.results[0].verdict, 'SLOP');
    assert.equal(batchCheck.results[0].scope, 'TWEET');
    assert.equal(batchCheck.results[0].source, 'post_cache');
    assert.equal(batchCheck.results[1].verdict, 'ALLOW');
  } finally {
    await srv.close();
  }
});

test('Innocence-presumption appeals remove ai_verified, post_escalation, and quorum=2 accounts on 1 appeal, and APPEAL_TWEET flips post_decisions', async () => {
  let decisionShouldBeSlop = true;
  const mockGemini = new AiVerifier({
    geminiKey: 'gm-test-key',
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      const answers = {};
      if (body.questions.is_slop_account) {
        answers.is_slop_account = { type: 'noul', noul: decisionShouldBeSlop ? 0.92 : 0.1, confidence: 0.95 };
        answers.post_is_slop = { type: 'noul', noul: 0.9, confidence: 0.95 };
        answers.account_severity = { type: 'score', score: decisionShouldBeSlop ? 3 : 0 };
      } else {
        for (const qKey of Object.keys(body.questions)) {
          if (qKey.endsWith('_slop')) {
            answers[qKey] = { type: 'noul', noul: decisionShouldBeSlop ? 0.92 : 0.1, confidence: 0.95 };
          }
        }
      }
      return new Response(JSON.stringify({ answers }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });

  const srv = await startTestServer({
    reportQuorum: 2,
    escalationThreshold: 3,
    aiVerifier: mockGemini,
  });

  try {
    // 1. ai_verified account removed by 1 appeal
    await fetch(`${srv.baseUrl}/api/v1/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'BLOCK_ACCOUNT', handle: 'ai_mistake', tweetId: '300001', text: 'spammy?', clientId: 'u1' }),
    });
    const apAi = await (
      await fetch(`${srv.baseUrl}/api/v1/signal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'APPEAL_ACCOUNT', handle: 'ai_mistake', clientId: 'u2' }),
      })
    ).json();
    assert.equal(apAi.removedFromBlacklist, true);

    // 2. post_escalation account removed by 1 appeal
    await fetch(`${srv.baseUrl}/api/v1/classify/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          { tweetId: '300011', handle: 'esc_mistake', text: 'post 1' },
          { tweetId: '300012', handle: 'esc_mistake', text: 'post 2' },
          { tweetId: '300013', handle: 'esc_mistake', text: 'post 3' },
        ],
      }),
    });
    const beforeEscAppeal = await (await fetch(`${srv.baseUrl}/api/v1/blacklist`)).json();
    assert.equal(beforeEscAppeal.accounts.some((a) => a.handle === 'esc_mistake'), true);

    const apEsc = await (
      await fetch(`${srv.baseUrl}/api/v1/signal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'APPEAL_ACCOUNT', handle: 'esc_mistake', clientId: 'u2' }),
      })
    ).json();
    assert.equal(apEsc.removedFromBlacklist, true);

    // 3. quorum=2 account (2 reports) removed by 1 appeal (1 appeal offsets 2 reports -> 2 - 2*1 = 0 < 2)
    await fetch(`${srv.baseUrl}/api/v1/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'BLOCK_ACCOUNT', handle: 'quorum_mistake', clientId: 'u1' }),
    });
    await fetch(`${srv.baseUrl}/api/v1/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'BLOCK_ACCOUNT', handle: 'quorum_mistake', clientId: 'u2' }),
    });
    const fullCursor = (await (await fetch(`${srv.baseUrl}/api/v1/blacklist`)).json()).version;
    const apQuorum = await (
      await fetch(`${srv.baseUrl}/api/v1/signal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'APPEAL_ACCOUNT', handle: 'quorum_mistake', clientId: 'u3' }),
      })
    ).json();
    assert.equal(apQuorum.removedFromBlacklist, true);

    const delta = await (await fetch(`${srv.baseUrl}/api/v1/blacklist?sinceVersion=${fullCursor}`)).json();
    assert.equal(delta.incremental, true);
    assert.deepEqual(delta.removed, ['quorum_mistake']);

    // 4. APPEAL_TWEET flips cached post_decisions from SLOP -> ALLOW (appealed)
    const appealPost = await (
      await fetch(`${srv.baseUrl}/api/v1/signal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'APPEAL_TWEET', handle: 'esc_mistake', tweetId: '300011', clientId: 'u2' }),
      })
    ).json();
    assert.equal(appealPost.flippedToAllow, true);

    const recheck = await (
      await fetch(`${srv.baseUrl}/api/v1/classify/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [{ tweetId: '300011', handle: 'esc_mistake', text: 'post 1' }] }),
      })
    ).json();
    assert.equal(recheck.results[0].verdict, 'ALLOW');
    assert.equal(recheck.results[0].source, 'post_cache');
  } finally {
    await srv.close();
  }
});

test('Passwordless anti-abuse enforces IP limits and daily budget gracefully, and contradiction guard protects uncertain accounts', async () => {
  let aiCalls = 0;
  const mockAi = new AiVerifier({
    geminiKey: 'gm-test-key',
    fetchImpl: async () => {
      aiCalls += 1;
      return new Response(
        JSON.stringify({
          answers: {
            p_0_slop: { type: 'noul', noul: 0.9, confidence: 0.9 },
            p_1_slop: { type: 'noul', noul: 0.9, confidence: 0.9 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  // IP minute limit = 2 items
  const srv = await startTestServer({
    ipMinuteItemLimit: 2,
    ipDailyItemLimit: 10,
    aiDailyItemLimit: 10,
    aiVerifier: mockAi,
  });

  try {
    const okRes = await (
      await fetch(`${srv.baseUrl}/api/v1/classify/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.5' },
        body: JSON.stringify({
          items: [
            { tweetId: '400001', handle: 'u1', text: 'post 1' },
            { tweetId: '400002', handle: 'u2', text: 'post 2' },
          ],
        }),
      })
    ).json();
    assert.equal(aiCalls, 1);
    assert.equal(okRes.results[0].verdict, 'SLOP');

    // Exceeding IP minute limit gracefully falls back to ALLOW without calling AI
    const limitedRes = await (
      await fetch(`${srv.baseUrl}/api/v1/classify/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.5' },
        body: JSON.stringify({
          items: [{ tweetId: '400003', handle: 'u3', text: 'post 3' }],
        }),
      })
    ).json();
    assert.equal(aiCalls, 1);
    assert.equal(limitedRes.results[0].verdict, 'ALLOW');
    assert.equal(limitedRes.results[0].source, 'rate_limited_allow');
  } finally {
    await srv.close();
  }

  // Explicit allowPublicClassify='false' still enforces 403
  const lockedSrv = await startTestServer({
    allowPublicClassify: 'false',
    aiVerifier: new AiVerifier({ apiKey: '' }),
  });
  try {
    const res403 = await fetch(`${lockedSrv.baseUrl}/api/v1/classify/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ tweetId: '1', handle: 'test', text: 'hello' }] }),
    });
    assert.equal(res403.status, 403);
  } finally {
    await lockedSrv.close();
  }

  // Contradiction guard on verifyAccountCandidate
  const contradictory = new AiVerifier({
    geminiKey: 'gm-test-key',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          answers: {
            is_slop_account: { type: 'noul', noul: 0.85, confidence: 0.9 },
            post_is_slop: { type: 'noul', noul: 0.85, confidence: 0.9 },
            account_severity: { type: 'score', score: 0.4 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      ),
  });
  const check = await contradictory.verifyAccountCandidate({ handle: 'maybe_normal', text: 'Debugging streams' });
  assert.equal(check.verdict, 'UNCERTAIN');

  // Ring-buffer decision_logs enforces maxDecisionLogs cap
  const { FlywheelStore } = await import('../../worker/src/flywheelStore.js');
  const { createSqliteD1Database } = await import('../src/d1Sqlite.js');
  const ringDb = createSqliteD1Database(':memory:');
  try {
    const ringStore = new FlywheelStore(ringDb, { maxDecisionLogs: 50 });
    const rows = Array.from({ length: 65 }, (_, idx) => ({
      tweetId: `ring_${idx}`,
      handle: `user_${idx}`,
      isReply: true,
      isVerified: idx % 2 === 0,
      verdict: idx % 5 === 0 ? 'SLOP' : 'ALLOW',
      slopProb: idx / 100,
      confidence: 0.9,
      text: `Sample reply ${idx}`,
      parentText: 'Parent',
    }));
    await ringStore.appendDecisionLogs(rows);
    const cnt = await ringDb.prepare('SELECT COUNT(*) AS cnt, MIN(tweet_id) AS oldest FROM decision_logs').first();
    assert.equal(Number(cnt.cnt), 50);
    const firstRow = await ringDb.prepare('SELECT tweet_id FROM decision_logs ORDER BY id ASC LIMIT 1').first();
    assert.equal(firstRow.tweet_id, 'ring_15');
  } finally {
    ringDb.close();
  }
});

test('FlywheelStore maintains flywheel_counters via triggers, caches getStats, prunes without full scans, and runs 0 COUNT(*) queries', async () => {
  const { FlywheelStore } = await import('../../worker/src/flywheelStore.js');
  const { createSqliteD1Database } = await import('../src/d1Sqlite.js');

  const rawDb = createSqliteD1Database(':memory:');
  const executedSql = [];
  const trackedDb = {
    prepare(sql) {
      executedSql.push(sql);
      return rawDb.prepare(sql);
    },
    batch(stmts) {
      return rawDb.batch(stmts);
    },
    exec(sql) {
      executedSql.push(sql);
      return rawDb.exec(sql);
    },
    close() {
      rawDb.close();
    },
  };

  try {
    const store = new FlywheelStore(trackedDb, {
      reportQuorum: 2,
      escalationThreshold: 2,
      maxSamples: 100,
      maxPostDecisions: 100,
      maxDecisionLogs: 50,
      statsCacheTtlMs: 60_000,
    });

    await store.ensureSchema();
    executedSql.length = 0;

    // 1. Save 2 SLOP + 2 ALLOW decisions and verify counters
    await store.savePostDecisions([
      { tweetId: '100001', handle: 'bot_a', verdict: 'SLOP', confidence: 0.9, source: 'ai_model' },
      { tweetId: '100002', handle: 'bot_b', verdict: 'SLOP', confidence: 0.9, source: 'ai_model' },
      { tweetId: '100003', handle: 'clean_c', verdict: 'ALLOW', confidence: 0.9, source: 'ai_model' },
      { tweetId: '100004', handle: 'clean_d', verdict: 'ALLOW', confidence: 0.9, source: 'ai_model' },
    ]);

    // Upsert existing tweetId 100001 without changing verdict should keep counts unchanged
    await store.savePostDecisions([
      { tweetId: '100001', handle: 'bot_a', verdict: 'SLOP', confidence: 0.95, source: 'ai_model' },
    ]);

    // 2. APPEAL_TWEET flips 100001 from SLOP -> ALLOW (adds 1 sample, slopPostCount 2 -> 1, cachedPostCount stays 4)
    await store.recordSignal({ type: 'APPEAL_TWEET', handle: 'bot_a', tweetId: '100001', clientId: 'u1', text: 'false positive' });

    // 3. BLOCK_ACCOUNT reaching quorum activates blacklist (blacklistCount 0 -> 1, adds 2 samples)
    await store.recordSignal({ type: 'BLOCK_ACCOUNT', handle: 'spammer_x', tweetId: '100005', clientId: 'u1', text: 'spam 1' });
    await store.recordSignal({ type: 'BLOCK_ACCOUNT', handle: 'spammer_x', tweetId: '100006', clientId: 'u2', text: 'spam 2' });

    // Duplicate sample key (same clientId + signalType + handle + tweetId) should upsert without incrementing sampleCount
    await store.recordSignal({ type: 'BLOCK_ACCOUNT', handle: 'spammer_x', tweetId: '100005', clientId: 'u1', text: 'spam 1 edited' });

    executedSql.length = 0;
    const stats1 = await store.getStats();
    assert.equal(stats1.cachedPostCount, 4);
    assert.equal(stats1.slopPostCount, 1);
    assert.equal(stats1.blacklistCount, 1);
    assert.equal(stats1.blacklistVersion, 1);
    assert.equal(stats1.sampleCount, 3);
    assert.equal(
      executedSql.some((s) => /\bCOUNT\s*\(/i.test(s)),
      false,
      `getStats must not run COUNT(*), got: ${executedSql.join(' | ')}`
    );

    // Second getStats() within TTL hits in-memory cache with 0 DB queries
    executedSql.length = 0;
    const statsCached = await store.getStats();
    assert.deepEqual(statsCached, stats1);
    assert.equal(executedSql.length, 0);

    // 4. APPEAL_ACCOUNT deactivates blacklist (blacklistCount 1 -> 0, blacklistVersion 1 -> 2, adds 1 sample)
    await store.recordSignal({ type: 'APPEAL_ACCOUNT', handle: 'spammer_x', clientId: 'u3', text: 'not spam' });
    const statsAfterAppeal = await store.getStats();
    assert.equal(statsAfterAppeal.blacklistCount, 0);
    assert.equal(statsAfterAppeal.blacklistVersion, 2);
    assert.equal(statsAfterAppeal.sampleCount, 4);

    // UNBLOCK_ACCOUNT removes u1's FN_ACCOUNT sample (sampleCount 4 -> 3)
    await store.recordSignal({ type: 'UNBLOCK_ACCOUNT', handle: 'spammer_x', clientId: 'u1' });
    const statsAfterUnblock = await store.getStats();
    assert.equal(statsAfterUnblock.sampleCount, 3);

    // 5. Ring-buffer decision_logs enforces maxDecisionLogs with 0 COUNT(*) queries
    executedSql.length = 0;
    await store.appendDecisionLogs(
      Array.from({ length: 65 }, (_, idx) => ({
        tweetId: `no_count_${idx}`,
        handle: `u_${idx}`,
        verdict: idx % 2 === 0 ? 'SLOP' : 'ALLOW',
        slopProb: 0.5,
        confidence: 0.8,
        text: `text ${idx}`,
      }))
    );
    assert.equal(
      executedSql.some((s) => /\bCOUNT\s*\(/i.test(s)),
      false,
      'appendDecisionLogs must not run COUNT(*)'
    );
    const logCnt = await rawDb.prepare('SELECT COUNT(*) AS cnt FROM decision_logs').first();
    assert.equal(Number(logCnt.cnt), 50);

    // 6. getBlacklist with up-to-date sinceVersion skips the delta row query
    const currentBl = await store.getBlacklist();
    executedSql.length = 0;
    const deltaEmpty = await store.getBlacklist({ sinceVersion: currentBl.version });
    assert.equal(deltaEmpty.incremental, true);
    assert.deepEqual(deltaEmpty.accounts, []);
    assert.deepEqual(deltaEmpty.removed, []);
    assert.equal(executedSql.length, 1);

    // 7. maxPostDecisions & maxSamples pruning keep flywheel_counters accurate
    const smallStore = new FlywheelStore(createSqliteD1Database(':memory:'), {
      maxPostDecisions: 100,
      maxSamples: 100,
      statsCacheTtlMs: 0,
    });
    await smallStore.ensureSchema();
    await smallStore.savePostDecisions(
      Array.from({ length: 105 }, (_, i) => ({
        tweetId: `${200000 + i}`,
        handle: `h_${i}`,
        verdict: i === 0 ? 'SLOP' : 'ALLOW',
        confidence: 0.9,
        source: 'ai_model',
      }))
    );
    for (let i = 0; i < 103; i += 1) {
      await smallStore.recordSignal({
        type: 'BLOCK_TWEET',
        handle: `s_${i}`,
        tweetId: `${300000 + i}`,
        clientId: `c_${i}`,
        text: `slop sample ${i}`,
      });
    }
    const prunedStats = await smallStore.getStats();
    assert.equal(prunedStats.cachedPostCount, 100);
    assert.equal(prunedStats.slopPostCount, 1);
    assert.equal(prunedStats.sampleCount, 100);
    smallStore.db.close();
  } finally {
    trackedDb.close();
  }
});

test('FlywheelStore preserves context & original AI scores in flywheel_samples/post_decisions and migrates pre-0.2.2 schemas cleanly', async () => {
  const { FlywheelStore } = await import('../../worker/src/flywheelStore.js');
  const { createSqliteD1Database } = await import('../src/d1Sqlite.js');

  // 1. Test idempotent migration from pre-0.2.2 tables lacking the new columns
  const legacyDb = createSqliteD1Database(':memory:');
  try {
    await legacyDb.exec(`
      CREATE TABLE post_decisions (
        tweet_id TEXT PRIMARY KEY,
        handle TEXT NOT NULL DEFAULT '',
        verdict TEXT NOT NULL,
        confidence REAL NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'ai_model',
        reason TEXT NOT NULL DEFAULT '',
        report_count INTEGER NOT NULL DEFAULT 0,
        appeal_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE flywheel_samples (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        signal_type TEXT NOT NULL,
        handle TEXT NOT NULL DEFAULT '',
        tweet_id TEXT NOT NULL DEFAULT '',
        display_name TEXT NOT NULL DEFAULT '',
        text TEXT NOT NULL DEFAULT '',
        quoted_text TEXT NOT NULL DEFAULT '',
        reason TEXT NOT NULL DEFAULT '',
        client_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (client_id, signal_type, handle, tweet_id)
      );
    `);
    const legacyStore = new FlywheelStore(legacyDb, { statsCacheTtlMs: 0 });
    await legacyStore.ensureSchema();
    const excerptCols = await legacyDb.prepare('PRAGMA table_info(post_decisions)').all();
    for (const name of ['text_excerpt', 'quoted_excerpt', 'parent_excerpt']) {
      assert.ok(excerptCols.results.some((col) => col.name === name));
    }
    // Re-running migration should be a safe no-op
    await legacyStore._ensureColumnMigrations();

    await legacyStore.savePostDecisions([
      { tweetId: '500001', handle: 'legacy_u', verdict: 'SLOP', confidence: 0.81, slopProb: 0.81, source: 'ai_model' },
    ]);
    await legacyStore.recordSignal({
      type: 'APPEAL_TWEET',
      tweetId: '500001',
      handle: 'legacy_u',
      text: 'Short genuine reply',
      parentHandle: 'op_legacy',
      parentText: 'Parent body',
      quotedHandle: 'q_legacy',
      quotedText: 'Quoted body',
      isReply: true,
      isVerified: true,
      clientId: 'cli-1',
    });

    const migratedSample = await legacyDb
      .prepare('SELECT quoted_handle, parent_handle, parent_text, is_reply, is_verified, orig_verdict, orig_slop_prob, orig_source FROM flywheel_samples WHERE tweet_id = ?')
      .bind('500001')
      .first();
    assert.equal(migratedSample.quoted_handle, 'q_legacy');
    assert.equal(migratedSample.parent_handle, 'op_legacy');
    assert.equal(migratedSample.parent_text, 'Parent body');
    assert.equal(migratedSample.is_reply, 1);
    assert.equal(migratedSample.is_verified, 1);
    assert.equal(migratedSample.orig_verdict, 'SLOP');
    assert.equal(migratedSample.orig_slop_prob, 0.81);
    assert.equal(migratedSample.orig_source, 'ai_model');

    const postAfterAppeal = await legacyDb
      .prepare('SELECT verdict, source, slop_prob FROM post_decisions WHERE tweet_id = ?')
      .bind('500001')
      .first();
    assert.equal(postAfterAppeal.verdict, 'ALLOW');
    assert.equal(postAfterAppeal.source, 'appealed');
    assert.equal(postAfterAppeal.slop_prob, 0.81);
  } finally {
    legacyDb.close();
  }

  // 2. End-to-end HTTP test verifying slopProb in post_cache and context forwarding on BLOCK_TWEET / APPEAL_TWEET
  const capturedVerifierItems = [];
  let missedAiCalls = 0;
  const mockGemini = new AiVerifier({
    geminiKey: 'gm-test-key',
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      capturedVerifierItems.push(body.input);
      const answers = {};
      if (body.input.includes('Appealable slop reply')) {
        answers.p_0_slop = { type: 'noul', noul: 0.83, confidence: 0.91 };
      } else if (body.input.includes('Missed AI slop')) {
        missedAiCalls += 1;
        answers.p_0_slop =
          missedAiCalls === 1
            ? { type: 'noul', noul: 0.05, confidence: 0.95 }
            : { type: 'noul', noul: 0.79, confidence: 0.88 };
      }
      return new Response(JSON.stringify({ answers }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });

  const srv = await startTestServer({ reportQuorum: 2, aiVerifier: mockGemini });
  try {
    // Classify SLOP item -> post_decisions stores slop_prob=0.83 -> APPEAL_TWEET snapshots SLOP/0.83 and preserves post_decisions.slop_prob
    await fetch(`${srv.baseUrl}/api/v1/classify/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          {
            tweetId: '500010',
            handle: 'human_replier',
            isReply: true,
            isVerified: true,
            parentHandle: 'focal_author',
            parentText: 'Thread context text',
            text: 'Appealable slop reply',
          },
        ],
      }),
    });

    const cachedHit = await (
      await fetch(`${srv.baseUrl}/api/v1/classify/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ tweetId: '500010', handle: 'human_replier', text: 'Appealable slop reply' }],
        }),
      })
    ).json();
    assert.equal(cachedHit.results[0].source, 'post_cache');
    assert.equal(cachedHit.results[0].slopProb, 0.83);

    await fetch(`${srv.baseUrl}/api/v1/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'APPEAL_TWEET',
        tweetId: '500010',
        handle: 'human_replier',
        quotedHandle: 'q_author',
        quotedText: 'Quoted clip',
        parentHandle: 'focal_author',
        parentText: 'Thread context text',
        isReply: true,
        isVerified: true,
        text: 'Appealable slop reply',
        clientId: 'cli-a',
      }),
    });

    const fpSample = await srv.db
      .prepare('SELECT orig_verdict, orig_slop_prob, orig_source, parent_handle, parent_text, quoted_handle, is_reply, is_verified FROM flywheel_samples WHERE tweet_id = ?')
      .bind('500010')
      .first();
    assert.equal(fpSample.orig_verdict, 'SLOP');
    assert.equal(fpSample.orig_slop_prob, 0.83);
    assert.equal(fpSample.orig_source, 'ai_model');
    assert.equal(fpSample.parent_handle, 'focal_author');
    assert.equal(fpSample.parent_text, 'Thread context text');
    assert.equal(fpSample.quoted_handle, 'q_author');
    assert.equal(fpSample.is_reply, 1);
    assert.equal(fpSample.is_verified, 1);

    const postRow = await srv.db.prepare('SELECT verdict, source, slop_prob FROM post_decisions WHERE tweet_id = ?').bind('500010').first();
    assert.equal(postRow.verdict, 'ALLOW');
    assert.equal(postRow.source, 'appealed');
    assert.equal(postRow.slop_prob, 0.83);

    // Classify ALLOW item (p=0.31) -> BLOCK_TWEET preserves orig_verdict=ALLOW/0.31 AND passes parentText/isReply/isVerified to AI verification
    await fetch(`${srv.baseUrl}/api/v1/classify/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          {
            tweetId: '500011',
            handle: 'slop_missed',
            isReply: true,
            isVerified: true,
            parentHandle: 'focal_author',
            parentText: 'Original focal post for FN',
            text: 'Missed AI slop text',
          },
        ],
      }),
    });

    await fetch(`${srv.baseUrl}/api/v1/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'BLOCK_TWEET',
        tweetId: '500011',
        handle: 'slop_missed',
        isReply: true,
        isVerified: true,
        parentHandle: 'focal_author',
        parentText: 'Original focal post for FN',
        text: 'Missed AI slop text',
        clientId: 'cli-b',
      }),
    });

    const fnSample = await srv.db
      .prepare('SELECT orig_verdict, orig_slop_prob, orig_source, parent_handle, parent_text, is_reply, is_verified FROM flywheel_samples WHERE tweet_id = ?')
      .bind('500011')
      .first();
    assert.equal(fnSample.orig_verdict, 'ALLOW');
    assert.equal(fnSample.orig_slop_prob, 0.05);
    assert.equal(fnSample.orig_source, 'ai_model');
    assert.equal(fnSample.parent_handle, 'focal_author');
    assert.equal(fnSample.is_reply, 1);
    assert.equal(fnSample.is_verified, 1);
    assert.ok(capturedVerifierItems[capturedVerifierItems.length - 1].includes('Original focal post for FN'));
  } finally {
    await srv.close();
  }
});

test('SLOP excerpts survive log rotation, appeals and capacity pruning; ALLOW stores no body', async () => {
  const { FlywheelStore } = await import('../../worker/src/flywheelStore.js');
  const { createSqliteD1Database } = await import('../src/d1Sqlite.js');
  const db = createSqliteD1Database(':memory:');
  const store = new FlywheelStore(db, { maxPostDecisions: 100, maxDecisionLogs: 50 });
  try {
    await store.savePostDecisions([
      { tweetId: '900001', verdict: 'SLOP', text: `  ${'正文'.repeat(200)}  `, quotedText: '引用'.repeat(200), parentText: '父帖'.repeat(200) },
      { tweetId: '900002', verdict: 'ALLOW', text: 'private allow', quotedText: 'quote', parentText: 'parent' },
    ]);
    let row = await db.prepare('SELECT * FROM post_decisions WHERE tweet_id = ?').bind('900001').first();
    assert.equal(row.text_excerpt.length, 300);
    assert.equal(row.quoted_excerpt.length, 300);
    assert.equal(row.parent_excerpt.length, 200);
    const original = row.text_excerpt;
    row = await db.prepare('SELECT * FROM post_decisions WHERE tweet_id = ?').bind('900002').first();
    assert.equal(row.text_excerpt, '');
    assert.equal(row.quoted_excerpt, '');
    assert.equal(row.parent_excerpt, '');
    await store.savePostDecisions([{ tweetId: '900001', verdict: 'SLOP', text: 'replacement' }]);
    await store.recordSignal({ type: 'APPEAL_TWEET', tweetId: '900001', clientId: 'reviewer' });
    await store.savePostDecisions(Array.from({ length: 110 }, (_, i) => ({ tweetId: String(910000 + i), verdict: 'ALLOW', text: 'not retained' })));
    await store.appendDecisionLogs(Array.from({ length: 60 }, (_, i) => ({ tweetId: String(910000 + i), verdict: 'ALLOW', text: 'temporary' })));
    row = await db.prepare('SELECT * FROM post_decisions WHERE tweet_id = ?').bind('900001').first();
    assert.equal(row.verdict, 'ALLOW');
    assert.equal(row.source, 'appealed');
    assert.equal(row.text_excerpt, original);
    assert.equal(row.quoted_excerpt.length, 300);
    assert.equal(row.parent_excerpt.length, 200);
    // Missing context on an old SLOP row can be filled by a later SLOP decision.
    await store.savePostDecisions([{ tweetId: '920001', verdict: 'SLOP' }]);
    await store.savePostDecisions([{ tweetId: '920001', verdict: 'ALLOW', text: 'ignored' }]);
    await store.savePostDecisions([{ tweetId: '920001', verdict: 'SLOP', text: 'recovered' }]);
    row = await db.prepare('SELECT * FROM post_decisions WHERE tweet_id = ?').bind('920001').first();
    assert.equal(row.text_excerpt, 'recovered');

    // Excerpts older than 90 days are cleared while verdict/source/reason stay intact.
    const staleIso = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000).toISOString();
    await db.prepare('UPDATE post_decisions SET updated_at = ? WHERE tweet_id = ?').bind(staleIso, '900001').run();
    store._lastExcerptPruneMs = 0;
    await store.savePostDecisions([{ tweetId: '920002', verdict: 'ALLOW' }]);
    row = await db.prepare('SELECT verdict, source, text_excerpt, quoted_excerpt, parent_excerpt FROM post_decisions WHERE tweet_id = ?').bind('900001').first();
    assert.equal(row.verdict, 'ALLOW');
    assert.equal(row.source, 'appealed');
    assert.equal(row.text_excerpt, '');
    assert.equal(row.quoted_excerpt, '');
    assert.equal(row.parent_excerpt, '');
    row = await db.prepare('SELECT text_excerpt FROM post_decisions WHERE tweet_id = ?').bind('920001').first();
    assert.equal(row.text_excerpt, 'recovered');
  } finally {
    db.close();
  }
});

test('AiVerifier treats missing decision answers as ai_fallback_allow and eval enforces verified labels, F1=0, and non-zero failure exits', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { AiVerifier } = await import('../../worker/src/aiVerifier.js');
  const { evaluateWithVerifier, loadDatasetSamples } = await import('../src/eval.js');

  const emptyAnswerVerifier = new AiVerifier({
    apiKey: 'test-key',
    fetchImpl: async () => new Response(JSON.stringify({ answers: {} }), { status: 200 }),
  });
  const [res] = await emptyAnswerVerifier.classifyTweetsBatch([
    { tweetId: '1001', handle: 'alice', text: 'hello world', isReply: true },
  ]);
  assert.equal(res.source, 'ai_fallback_allow');
  assert.equal(res.slopProb, null);
  assert.equal(res.reason, 'Missing decision answer');

  const evalRep = await evaluateWithVerifier(
    [{ sampleId: 's1', tweetId: '1001', handle: 'alice', text: 'hello world', isReply: true, signalType: 'FN_TWEET' }],
    emptyAnswerVerifier
  );
  assert.equal(evalRep.failures, 1);
  assert.equal(evalRep.evaluated, 0);
  assert.equal(evalRep.accuracy, null);
  assert.equal(evalRep.precision, null);
  assert.equal(evalRep.recall, null);
  assert.equal(evalRep.f1, null);
  assert.equal(evalRep.fpRate, null);

  // TP=0, FP=1, FN=1 => F1 denominator is 2, so F1 must be 0 (not null)
  const wrongVerifier = {
    classifyTweetsBatch: async (items) =>
      items.map((it) => ({
        verdict: it.tweetId === 't_fn' ? 'ALLOW' : 'SLOP',
        source: 'ai_model',
        slopProb: it.tweetId === 't_fn' ? 0.1 : 0.9,
        reason: 'test',
      })),
  };
  const zeroF1Rep = await evaluateWithVerifier(
    [
      { sampleId: 'fn1', tweetId: 't_fn', handle: 'a', text: 'x', signalType: 'FN_TWEET' },
      { sampleId: 'fp1', tweetId: 't_fp', handle: 'b', text: 'y', signalType: 'FP_TWEET' },
    ],
    wrongVerifier
  );
  assert.equal(zeroF1Rep.tp, 0);
  assert.equal(zeroF1Rep.fp, 1);
  assert.equal(zeroF1Rep.fn, 1);
  assert.equal(zeroF1Rep.f1, 0);

  // Rows missing labelStatus must be excluded by default when no annotations file is supplied
  const tmpFile = path.join(os.tmpdir(), `baku-unlabeled-${Date.now()}.jsonl`);
  try {
    fs.writeFileSync(
      tmpFile,
      [
        JSON.stringify({ sampleId: 'u1', expectedVerdict: 'SLOP', input: { text: 'no labelStatus' } }),
        JSON.stringify({ sampleId: 'v1', expectedVerdict: 'SLOP', labelStatus: 'verified', input: { text: 'verified row' } }),
      ].join('\n') + '\n',
      'utf8'
    );
    const defaultLoaded = loadDatasetSamples(tmpFile);
    assert.equal(defaultLoaded.samples.length, 1);
    assert.equal(defaultLoaded.samples[0].sampleId, 'v1');
    assert.equal(defaultLoaded.heldOutUnverified, 1);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test('syncRemoteSamples handles empty-to-populated in-place updates, created_at updates, conflicts, idempotency, and strict 2-min burst windows', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { syncRemoteSamples } = await import('../src/syncSamples.js');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baku-sync-test-'));
  try {
    // 1. Batch with only empty text advances cursor; later in-place text backfill on id=10 enters inbox
    const r1 = syncRemoteSamples({
      evalDir: tmpDir,
      queryFn: () => [
        { id: 10, signal_type: 'FN_TWEET', handle: 'a', tweet_id: 't10', text: '', quoted_text: '', client_id: 'ext-111', created_at: '2026-12-30T10:00:00Z' },
      ],
    });
    assert.equal(r1.lastSampleId, 10);
    assert.equal(r1.filteredEmpty, 1);

    const r1b = syncRemoteSamples({
      evalDir: tmpDir,
      queryFn: () => [
        { id: 10, signal_type: 'FN_TWEET', handle: 'a', tweet_id: 't10', text: 'backfilled text', quoted_text: '', client_id: 'ext-111', created_at: '2026-12-30T10:00:00Z' },
      ],
    });
    assert.equal(r1b.inserted, 1);
    assert.equal(r1b.totalInbox, 1);

    // 2. Strict 2-min sliding window: 10:00:00, 10:01:30, 10:03:00 spans 3 min -> NOT a burst
    const rSpread = syncRemoteSamples({
      evalDir: tmpDir,
      queryFn: () => [
        { id: 10, signal_type: 'FN_TWEET', handle: 'a', tweet_id: 't10', text: 'backfilled text', quoted_text: '', client_id: 'ext-111', created_at: '2026-12-30T10:00:00Z' },
        { id: 11, signal_type: 'FN_TWEET', handle: 'a2', tweet_id: 't11', text: 'mid text', quoted_text: '', client_id: 'ext-111', created_at: '2026-12-30T10:01:30Z' },
        { id: 12, signal_type: 'FN_TWEET', handle: 'a3', tweet_id: 't12', text: 'late text', quoted_text: '', client_id: 'ext-111', created_at: '2026-12-30T10:03:00Z' },
      ],
    });
    assert.equal(rSpread.burstFlagged, 0);

    // 3. Updating only created_at on id=10 is detected and persisted
    const rTsUpdate = syncRemoteSamples({
      evalDir: tmpDir,
      queryFn: () => [
        { id: 10, signal_type: 'FN_TWEET', handle: 'a', tweet_id: 't10', text: 'backfilled text', quoted_text: '', client_id: 'ext-111', created_at: '2026-12-30T10:00:15Z' },
        { id: 11, signal_type: 'FN_TWEET', handle: 'a2', tweet_id: 't11', text: 'mid text', quoted_text: '', client_id: 'ext-111', created_at: '2026-12-30T10:01:30Z' },
        { id: 12, signal_type: 'FN_TWEET', handle: 'a3', tweet_id: 't12', text: 'late text', quoted_text: '', client_id: 'ext-111', created_at: '2026-12-30T10:03:00Z' },
      ],
    });
    assert.equal(rTsUpdate.updated, 1);

    // 4. True cross-batch burst (<= 2 min span) + conflict on t20 + idempotent rerun
    const rowsBatch2 = [
      { id: 20, signal_type: 'FN_TWEET', handle: 'b', tweet_id: 't20', text: 'first text', quoted_text: '', client_id: 'ext-aaa', created_at: '2026-12-30T10:05:00Z' },
      { id: 21, signal_type: 'FN_TWEET', handle: 'c', tweet_id: 't21', text: 'second text', quoted_text: '', client_id: 'ext-aaa', created_at: '2026-12-30T10:05:30Z' },
    ];
    syncRemoteSamples({ evalDir: tmpDir, queryFn: () => rowsBatch2 });
    syncRemoteSamples({ evalDir: tmpDir, queryFn: () => rowsBatch2 });

    const rowsBatch3 = [
      { id: 20, signal_type: 'FN_TWEET', handle: 'b', tweet_id: 't20', text: 'updated in-place text', quoted_text: '', client_id: 'ext-aaa', created_at: '2026-12-30T10:05:00Z' },
      { id: 21, signal_type: 'FN_TWEET', handle: 'c', tweet_id: 't21', text: 'second text', quoted_text: '', client_id: 'ext-aaa', created_at: '2026-12-30T10:05:30Z' },
      { id: 22, signal_type: 'FN_TWEET', handle: 'd', tweet_id: 't22', text: 'third burst text', quoted_text: '', client_id: 'ext-aaa', created_at: '2026-12-30T10:06:00Z' },
      { id: 23, signal_type: 'FP_TWEET', handle: 'b', tweet_id: 't20', text: 'appeal on t20', quoted_text: '', client_id: 'ext-9abde4cf-main', created_at: '2026-12-30T10:07:00Z' },
    ];
    const r3 = syncRemoteSamples({ evalDir: tmpDir, queryFn: () => rowsBatch3 });
    assert.equal(r3.totalInbox, 7);
    assert.equal(r3.updated, 2); // id=20 text+conflict updated, id=21 labelStatus updated to burst
    assert.equal(r3.conflictCount, 2);
    assert.equal(r3.burstFlagged, 2);

    const inbox = fs
      .readFileSync(path.join(tmpDir, 'inbox.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    assert.equal(inbox.find((x) => x.d1Id === 10).createdAt, '2026-12-30T10:00:15Z');
    assert.equal(inbox.find((x) => x.d1Id === 20).input.text, 'updated in-place text');
    assert.equal(inbox.find((x) => x.d1Id === 20).labelStatus, 'needs_review_conflict');
    assert.equal(inbox.find((x) => x.d1Id === 23).labelStatus, 'needs_review_conflict');
    assert.equal(inbox.find((x) => x.d1Id === 21).labelStatus, 'needs_review_burst');
    assert.equal(inbox.find((x) => x.d1Id === 22).labelStatus, 'needs_review_burst');

    // 5. Updating only pd_slop_prob persists and counts as updated; moving id=22 out of burst clears stale burst labels on id=21 even when id=21 is outside refresh window
    const rUnburst = syncRemoteSamples({
      evalDir: tmpDir,
      refreshWindow: 1,
      queryFn: () => [
        { id: 22, signal_type: 'FN_TWEET', handle: 'd', tweet_id: 't22', text: 'third burst text', quoted_text: '', client_id: 'ext-aaa', created_at: '2026-12-30T10:15:00Z', pd_slop_prob: 0.4 },
      ],
    });
    assert.equal(rUnburst.burstFlagged, 0);
    assert.ok(rUnburst.updated >= 2);
    const inboxAfter = fs
      .readFileSync(path.join(tmpDir, 'inbox.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    assert.equal(inboxAfter.find((x) => x.d1Id === 21).labelStatus, 'needs_review_ext');
    assert.equal(inboxAfter.find((x) => x.d1Id === 22).labelStatus, 'needs_review_ext');
    assert.equal(inboxAfter.find((x) => x.d1Id === 22).pdSlopProb, 0.4);

    // Updating only pd_slop_prob from 0.4 -> 0.55 triggers updated=1
    const rProbOnly = syncRemoteSamples({
      evalDir: tmpDir,
      refreshWindow: 1,
      queryFn: () => [
        { id: 22, signal_type: 'FN_TWEET', handle: 'd', tweet_id: 't22', text: 'third burst text', quoted_text: '', client_id: 'ext-aaa', created_at: '2026-12-30T10:15:00Z', pd_slop_prob: 0.55 },
      ],
    });
    assert.equal(rProbOnly.updated, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Low-score SLOP hits stay at L1 post scope without L2 escalation, 3-decimal rounding boundaries match thresholds, and legacy BYOK model migrates', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const vm = await import('node:vm');
  const { AiVerifier } = await import('../../worker/src/aiVerifier.js');
  const { FlywheelStore } = await import('../../worker/src/flywheelStore.js');
  const { createSqliteD1Database } = await import('../src/d1Sqlite.js');

  // 1. Legacy gemini-decision-1 migrates to gemini-decision-2 while custom model names are preserved
  const sharedSrc = fs.readFileSync(path.resolve(process.cwd(), 'extension/src/shared.js'), 'utf8');
  const sandbox = { globalThis: {} };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(sharedSrc, sandbox);
  const shared = sandbox.AntiSlopShared;
  assert.equal(shared.normalizeSettings({ aiModel: '' }).aiModel, 'gemini-decision-2');
  assert.equal(shared.normalizeSettings({ aiModel: 'gemini-decision-1' }).aiModel, 'gemini-decision-2');
  assert.equal(shared.normalizeSettings({ aiModel: 'custom-decision-x' }).aiModel, 'custom-decision-x');

  // 2. Rounding boundary check (0.0996 -> 0.100 SLOP, 0.0994 -> 0.099 ALLOW for Blue-V; 0.4496 -> 0.450 SLOP, 0.4494 -> 0.449 ALLOW for standard)
  const boundaryVerifier = new AiVerifier({
    apiKey: 'test-key',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          answers: {
            p_0_slop: { type: 'noul', noul: 0.0996 },
            p_1_slop: { type: 'noul', noul: 0.0994 },
            p_2_slop: { type: 'noul', noul: 0.4496 },
            p_3_slop: { type: 'noul', noul: 0.4494 },
          },
        }),
        { status: 200 }
      ),
  });
  const bRes = await boundaryVerifier.classifyTweetsBatch([
    { tweetId: 'b0', handle: 'u0', text: 'r0', isReply: true, isVerified: true },
    { tweetId: 'b1', handle: 'u1', text: 'r1', isReply: true, isVerified: true },
    { tweetId: 'b2', handle: 'u2', text: 't2', isReply: false, isVerified: false },
    { tweetId: 'b3', handle: 'u3', text: 't3', isReply: false, isVerified: false },
  ]);
  assert.equal(bRes[0].verdict, 'SLOP');
  assert.equal(bRes[1].verdict, 'ALLOW');
  assert.equal(bRes[2].verdict, 'SLOP');
  assert.equal(bRes[3].verdict, 'ALLOW');

  // 3. Three low-score (0.30) SLOP hits do NOT escalate to shared L2 blacklist, whereas three high-confidence (0.65) hits do
  const db = createSqliteD1Database(':memory:');
  const store = new FlywheelStore(db, { escalationThreshold: 3 });
  try {
    const lowEsc = await store.savePostDecisions([
      { tweetId: '700001', handle: 'borderline_user', verdict: 'SLOP', slopProb: 0.35, source: 'ai_model' },
      { tweetId: '700002', handle: 'borderline_user', verdict: 'SLOP', slopProb: 0.4, source: 'user_verified' },
      { tweetId: '700003', handle: 'borderline_user', verdict: 'SLOP', slopProb: 0.48, source: 'user_verified' },
    ]);
    assert.deepEqual(lowEsc.escalatedHandles, []);

    const highEsc = await store.savePostDecisions([
      { tweetId: '700011', handle: 'spam_user', verdict: 'SLOP', slopProb: 0.65, source: 'ai_model' },
      { tweetId: '700012', handle: 'spam_user', verdict: 'SLOP', slopProb: 0.72, source: 'ai_model' },
      { tweetId: '700013', handle: 'spam_user', verdict: 'SLOP', slopProb: 0.81, source: 'ai_model' },
    ]);
    assert.deepEqual(highEsc.escalatedHandles, ['spam_user']);

    // 4. Concurrent overwrite: earlier high-score (0.70) attributed to quoted_spammer overwritten by later low-score (0.30) attributed to outer_author must NOT carry 0.70 onto outer_author or escalate outer_author
    await store.savePostDecisions([
      { tweetId: '700021', handle: 'quoted_spammer', verdict: 'SLOP', slopProb: 0.7, source: 'ai_model' },
      { tweetId: '700022', handle: 'quoted_spammer', verdict: 'SLOP', slopProb: 0.7, source: 'ai_model' },
      { tweetId: '700023', handle: 'quoted_spammer', verdict: 'SLOP', slopProb: 0.7, source: 'ai_model' },
    ]);
    const overwriteEsc = await store.savePostDecisions([
      { tweetId: '700021', handle: 'outer_author', verdict: 'SLOP', slopProb: 0.3, source: 'ai_model' },
      { tweetId: '700022', handle: 'outer_author', verdict: 'SLOP', slopProb: 0.3, source: 'ai_model' },
      { tweetId: '700023', handle: 'outer_author', verdict: 'SLOP', slopProb: 0.3, source: 'ai_model' },
    ]);
    assert.deepEqual(overwriteEsc.escalatedHandles, []);
    const row21 = await db.prepare('SELECT handle, slop_prob FROM post_decisions WHERE tweet_id = ?').bind('700021').first();
    assert.equal(row21.handle, 'outer_author');
    assert.equal(row21.slop_prob, 0.3);
  } finally {
    db.close();
  }
});

test('getStats reports unbiased 7-day observedSlopRate7d across blacklist, cache, and AI evaluations', async () => {
  const { FlywheelStore } = await import('../../worker/src/flywheelStore.js');
  const { createSqliteD1Database } = await import('../src/d1Sqlite.js');
  const db = createSqliteD1Database(':memory:');
  const store = new FlywheelStore(db, { statsCacheTtlMs: 0 });
  try {
    await store.recordClassifyMetrics({ totalItems: 20, blacklistSlop: 2, cacheSlop: 1, aiItems: 15, aiSlop: 1 });
    await store.recordClassifyMetrics({ totalItems: 30, blacklistSlop: 1, cacheSlop: 0, aiItems: 25, aiSlop: 2 });
    const stats = await store.getStats();
    assert.equal(stats.observedSlopRate7d.totalItems, 50);
    assert.equal(stats.observedSlopRate7d.totalSlop, 7);
    assert.equal(stats.observedSlopRate7d.observedRate, 0.14);
    assert.equal(stats.observedSlopRate7d.aiItems, 40);
    assert.equal(stats.observedSlopRate7d.aiSlop, 3);
    assert.equal(stats.observedSlopRate7d.aiRate, 0.075);
  } finally {
    db.close();
  }
});
