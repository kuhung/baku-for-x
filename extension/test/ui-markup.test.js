import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const popup = readFileSync(new URL('../src/popup.html', import.meta.url), 'utf8');
const dashboard = readFileSync(new URL('../src/dashboard.html', import.meta.url), 'utf8');

test('popup keeps the page status and cloud warning together without a cumulative count', () => {
  const status = popup.match(/<section class="stats-well"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? '';
  assert.match(status, /id="pageStatus" role="status"/);
  assert.match(status, /id="cloudWarning"[^>]*\bhidden\b/);
  assert.doesNotMatch(popup, /serverStatusPill|totalCountVal|累计拦截/);
});

test('settings keep credentials in a closed disclosure and preserve stored badge options', () => {
  const advanced = dashboard.match(/<details class="sheet advanced-details">([\s\S]*?)<\/details>/)?.[1] ?? '';
  assert.match(advanced, /<summary>高级与自建设置<\/summary>/);
  const standard = dashboard.replace(advanced, '');
  for (const id of ['flywheelUrlInput', 'flywheelTokenInput', 'aiApiKeyInput', 'aiBaseUrlInput', 'aiModelInput']) {
    assert.ok(advanced.includes(`id="${id}"`), `${id} belongs in advanced settings`);
    assert.ok(!standard.includes(`id="${id}"`));
  }
  assert.match(standard, /id="cloudProtectionStats"[^>]*\bhidden\b/);
  assert.match(standard, /id="remoteBlacklistCountVal"/);
  assert.match(standard, /id="remoteSlopCountVal"/);
  assert.match(standard, /id="contributorsStat"[^>]*\bhidden\b/);
  assert.match(standard, /近 7 天共同贡献终端/);
  assert.doesNotMatch(dashboard, /topbarStatusBtn|flywheelDiagGrid|flywheelDiagEndpoint/);
  const badgeOptions = standard.match(/<select id="badgeModeSelect"[^>]*>([\s\S]*?)<\/select>/)?.[1] ?? '';
  assert.deepEqual(Array.from(badgeOptions.matchAll(/<option value="([^"]+)"/g), ([, value]) => value), ['corner', 'count', 'none']);
});
