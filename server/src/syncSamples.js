import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const DEFAULT_EVAL_DIR = path.resolve(process.cwd(), 'server/data/eval-sets');
const MAIN_CLIENT_PREFIX = process.env.MAIN_CLIENT_PREFIX || 'ext-9abde4cf';
const DEFAULT_REFRESH_WINDOW = 500;
const BURST_WINDOW_MS = 120_000;
const BURST_MIN_COUNT = 3;

function queryRemoteD1(sql) {
  const out = execFileSync(
    'npx',
    ['--yes', 'wrangler@4', 'd1', 'execute', 'anti-slop-db', '--remote', '--json', '--command', sql],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const start = out.indexOf('[\n');
  const altStart = start >= 0 ? start : out.indexOf('[');
  const parsed = JSON.parse(altStart >= 0 ? out.slice(altStart) : out);
  return parsed?.[0]?.results || [];
}

function getClientGroup(cid, mainPrefix = MAIN_CLIENT_PREFIX) {
  if (!cid) return 'other';
  if (mainPrefix && cid.startsWith(mainPrefix)) return 'main';
  return `ext-${cid.replace(/^ext-/, '').slice(0, 8)}`;
}

function isFnSignal(signalType) {
  return String(signalType || '').toUpperCase().startsWith('FN');
}

function computeBaseLabelStatus(rec) {
  const outerText = String(rec.input?.text || '').trim();
  const quotedText = String(rec.input?.quotedText || '').trim();
  if (!outerText && quotedText) return 'needs_review_empty_outer';
  if (rec.clientGroup === 'main') return 'main_feedback';
  if (!isFnSignal(rec.rawSignalType)) return 'ext_appeal';
  return 'needs_review_ext';
}

function toBaseRecord(r, mainPrefix = MAIN_CLIENT_PREFIX) {
  const clientGroup = getClientGroup(r.client_id, mainPrefix);
  const isFn = isFnSignal(r.signal_type);
  const expectedVerdict = isFn ? 'SLOP' : 'ALLOW';

  const rec = {
    sampleId: `d1-${r.id}`,
    d1Id: Number(r.id),
    split: 'inbox',
    expectedVerdict,
    labelStatus: 'needs_review_ext',
    conflict: false,
    clientGroup,
    clientId: String(r.client_id || ''),
    rawSignalType: String(r.signal_type || ''),
    createdAt: String(r.created_at || ''),
    origVerdict: r.orig_verdict || '',
    origSlopProb: r.orig_slop_prob ?? null,
    origSource: r.orig_source || '',
    pdVerdict: r.pd_verdict || '',
    pdSlopProb: r.pd_slop_prob ?? null,
    pdSource: r.pd_source || '',
    input: {
      tweetId: r.tweet_id || '',
      handle: r.handle || '',
      displayName: r.display_name || '',
      text: r.text || '',
      quotedHandle: r.quoted_handle || '',
      quotedText: r.quoted_text || '',
      parentHandle: r.parent_handle || '',
      parentText: r.parent_text || '',
      isReply: Boolean(r.is_reply),
      isVerified: Boolean(r.is_verified),
    },
  };
  rec.labelStatus = computeBaseLabelStatus(rec);
  return rec;
}

function recordFingerprint(rec) {
  return JSON.stringify({
    rawSignalType: rec.rawSignalType,
    createdAt: rec.createdAt,
    origVerdict: rec.origVerdict,
    origSlopProb: rec.origSlopProb ?? null,
    origSource: rec.origSource,
    pdVerdict: rec.pdVerdict,
    pdSlopProb: rec.pdSlopProb ?? null,
    pdSource: rec.pdSource,
    input: rec.input,
  });
}

/**
 * Pure idempotent merge:
 * - Keyed by d1Id (unique feedback row identity) so in-place D1 updates refresh existing rows
 * - Preserves conflicting FN/FP signals on the same tweetId and flags them as needs_review_conflict
 * - Runs external-client burst detection with a strict 2-minute sliding window across the entire merged set
 */
export function mergeSyncedSamples(existingRecords = [], rawRows = [], { mainPrefix = MAIN_CLIENT_PREFIX } = {}) {
  const byId = new Map();
  const prevDerived = new Map();
  for (const rec of existingRecords) {
    if (rec && Number.isFinite(Number(rec.d1Id))) {
      const id = Number(rec.d1Id);
      prevDerived.set(id, { labelStatus: rec.labelStatus, conflict: Boolean(rec.conflict) });
      const resetRec = { ...rec, conflict: false };
      if (resetRec.labelStatus !== 'verified') {
        resetRec.labelStatus = computeBaseLabelStatus(resetRec);
      }
      byId.set(id, resetRec);
    }
  }

  let inserted = 0;
  const updatedIds = new Set();
  let filteredEmpty = 0;

  for (const r of rawRows) {
    const id = Number(r?.id);
    if (!Number.isFinite(id) || id <= 0) continue;
    const text = String(r.text || '').trim();
    const quotedText = String(r.quoted_text || '').trim();
    if (!text && !quotedText) {
      filteredEmpty += 1;
      continue;
    }

    const nextRec = toBaseRecord(r, mainPrefix);
    const prev = byId.get(id);
    if (prev) {
      // Preserve verified manual annotations if already curated
      if (prev.labelStatus === 'verified') {
        nextRec.labelStatus = 'verified';
        nextRec.expectedVerdict = prev.expectedVerdict;
      }
      if (recordFingerprint(prev) !== recordFingerprint(nextRec)) {
        updatedIds.add(id);
      }
      byId.set(id, nextRec);
    } else {
      inserted += 1;
      byId.set(id, nextRec);
    }
  }

  const merged = Array.from(byId.values()).sort((a, b) => a.d1Id - b.d1Id);

  // Detect conflicting FN/FP signals on the same tweetId across all records
  const tweetSignals = new Map();
  for (const rec of merged) {
    const tid = rec.input?.tweetId;
    if (!tid) continue;
    let flags = tweetSignals.get(tid);
    if (!flags) {
      flags = { hasFn: false, hasFp: false };
      tweetSignals.set(tid, flags);
    }
    if (isFnSignal(rec.rawSignalType)) flags.hasFn = true;
    else flags.hasFp = true;
  }

  // Strict sliding-window burst detection: >= 3 external FN within a single 2-minute span (max - min <= BURST_WINDOW_MS)
  const nonMainByClient = new Map();
  for (const rec of merged) {
    if (rec.clientGroup === 'main' || !isFnSignal(rec.rawSignalType)) continue;
    const ts = Date.parse(rec.createdAt || '');
    if (Number.isNaN(ts)) continue;
    const key = rec.clientId || rec.clientGroup;
    let list = nonMainByClient.get(key);
    if (!list) {
      list = [];
      nonMainByClient.set(key, list);
    }
    list.push({ d1Id: rec.d1Id, ts });
  }
  const burstIds = new Set();
  for (const list of nonMainByClient.values()) {
    list.sort((a, b) => a.ts - b.ts);
    let left = 0;
    for (let right = 0; right < list.length; right += 1) {
      while (list[right].ts - list[left].ts > BURST_WINDOW_MS) {
        left += 1;
      }
      if (right - left + 1 >= BURST_MIN_COUNT) {
        for (let k = left; k <= right; k += 1) {
          burstIds.add(list[k].d1Id);
        }
      }
    }
  }

  let conflictCount = 0;
  let burstCount = 0;
  for (const rec of merged) {
    const tid = rec.input?.tweetId;
    const flags = tid ? tweetSignals.get(tid) : null;
    const hasConflict = Boolean(flags && flags.hasFn && flags.hasFp);
    if (hasConflict) {
      rec.conflict = true;
      conflictCount += 1;
      if (rec.labelStatus !== 'verified') {
        rec.labelStatus = 'needs_review_conflict';
      }
    } else if (burstIds.has(rec.d1Id)) {
      burstCount += 1;
      if (rec.labelStatus !== 'verified' && rec.labelStatus !== 'needs_review_empty_outer') {
        rec.labelStatus = 'needs_review_burst';
      }
    }
    const oldDerived = prevDerived.get(rec.d1Id);
    if (oldDerived && (oldDerived.labelStatus !== rec.labelStatus || oldDerived.conflict !== rec.conflict)) {
      updatedIds.add(rec.d1Id);
    }
  }

  return { merged, inserted, updated: updatedIds.size, filteredEmpty, conflictCount, burstCount };
}

function writeFileAtomic(targetPath, content) {
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

export function syncRemoteSamples({
  evalDir = DEFAULT_EVAL_DIR,
  dryRun = false,
  refreshWindow = DEFAULT_REFRESH_WINDOW,
  queryFn = queryRemoteD1,
  mainPrefix = MAIN_CLIENT_PREFIX,
} = {}) {
  fs.mkdirSync(evalDir, { recursive: true });
  const statePath = path.join(evalDir, 'sync-state.json');
  const inboxPath = path.join(evalDir, 'inbox.jsonl');

  const state = fs.existsSync(statePath)
    ? JSON.parse(fs.readFileSync(statePath, 'utf8'))
    : { lastSampleId: 0, lastSyncedAt: null, splits: {} };

  const lastId = Math.max(0, Math.floor(Number(state.lastSampleId || 0)));
  const minQueryId = Math.max(0, lastId - Math.max(0, Math.floor(Number(refreshWindow) || 0)));

  const sql = `
    SELECT
      fs.id, fs.signal_type, fs.handle, fs.tweet_id, fs.display_name,
      fs.text, fs.quoted_handle, fs.quoted_text, fs.parent_handle, fs.parent_text,
      fs.is_reply, fs.is_verified, fs.orig_verdict, fs.orig_slop_prob, fs.orig_source,
      fs.reason, fs.client_id, fs.created_at,
      pd.verdict AS pd_verdict, pd.slop_prob AS pd_slop_prob, pd.source AS pd_source
    FROM flywheel_samples fs
    LEFT JOIN post_decisions pd ON fs.tweet_id != '' AND fs.tweet_id = pd.tweet_id
    WHERE fs.id > ${minQueryId}
    ORDER BY fs.id ASC;
  `;

  const rawRows = queryFn(sql) || [];
  const newRawRows = rawRows.filter((r) => Number(r.id) > lastId);

  const existingRecords = fs.existsSync(inboxPath)
    ? fs
        .readFileSync(inboxPath, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];

  // Collect d1Ids already graduated into curated split files (excluding inbox.jsonl) so they aren't re-added to inbox
  const curatedIds = new Set();
  for (const f of fs.readdirSync(evalDir)) {
    if (!f.endsWith('.jsonl') || f === 'inbox.jsonl') continue;
    const lines = fs.readFileSync(path.join(evalDir, f), 'utf8').trim().split('\n').filter(Boolean);
    for (const line of lines) {
      try {
        const rec = JSON.parse(line);
        if (Number.isFinite(Number(rec.d1Id))) curatedIds.add(Number(rec.d1Id));
      } catch {
        // ignore malformed lines
      }
    }
  }

  // Merge all non-curated rows in the refresh window (catches newly populated previously-empty rows & in-place updates)
  const rowsToMerge = rawRows.filter((r) => !curatedIds.has(Number(r.id)));

  const { merged, inserted, updated, filteredEmpty, conflictCount, burstCount } = mergeSyncedSamples(
    existingRecords,
    rowsToMerge,
    { mainPrefix }
  );

  const maxFetchedId = rawRows.reduce((max, r) => Math.max(max, Number(r.id || 0)), lastId);

  if (!dryRun && (newRawRows.length > 0 || inserted > 0 || updated > 0)) {
    if (merged.length > 0) {
      writeFileAtomic(inboxPath, merged.map((r) => JSON.stringify(r)).join('\n') + '\n');
    }
    state.lastSampleId = maxFetchedId;
    state.lastSyncedAt = new Date().toISOString();
    state.splits = state.splits || {};
    state.splits['inbox.jsonl'] = {
      count: merged.length,
      conflicts: conflictCount,
      bursts: burstCount,
      updatedAt: state.lastSyncedAt,
    };
    writeFileAtomic(statePath, JSON.stringify(state, null, 2) + '\n');
  }

  return {
    newCount: newRawRows.length,
    inserted,
    updated,
    filteredEmpty,
    totalInbox: merged.length,
    conflictCount,
    burstFlagged: burstCount,
    lastSampleId: maxFetchedId,
    outFile: merged.length > 0 ? inboxPath : null,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const dryRun = process.argv.includes('--dry-run');
  const res = syncRemoteSamples({ dryRun });
  console.log('=== Anti-Slop Incremental Sample Sync ===');
  if (res.newCount === 0 && res.updated === 0) {
    console.log(`Up to date (lastSampleId=${res.lastSampleId}, 0 new rows, 0 updates).`);
  } else {
    console.log(
      `${dryRun ? '[DRY-RUN] ' : ''}New=${res.newCount} (inserted=${res.inserted}, updated=${res.updated}, filteredEmpty=${res.filteredEmpty}, conflicts=${res.conflictCount}, bursts=${res.burstFlagged}, lastSampleId=${res.lastSampleId}).`
    );
    if (res.outFile) console.log(`Inbox: ${res.outFile} (${res.totalInbox} total)`);
  }
}
