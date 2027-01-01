<div align="center">

# Baku for X Slop (静貘 · Baku)

**Silently hide AI template replies, copy-paste engagement bait, and promotional spam across X (Twitter) replies and timelines — zero-config out of the box, open-source under MIT.**

[中文](README.md) | [English](README_EN.md)

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/baku-%E9%9D%99%E8%B2%98-for-x/dkcjdiemeobepaahioaakahjijoigoad)
[![Microsoft Edge](https://img.shields.io/badge/Edge%20Add--ons-Install-0078D7?logo=microsoftedge&logoColor=white)](https://microsoftedge.microsoft.com/addons/detail/aidahmmeijkeljnfamincjidceplhkje)
[![Website: baku.kuhung.me](https://img.shields.io/badge/Website-baku.kuhung.me-10b981)](https://baku.kuhung.me/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

</div>

<p align="center">
  <img src="docs/assets/store/01-x-before-after.png" width="720" alt="Before and after comparison of Baku for X Slop filtering X replies" />
</p>

<p align="center">
  <sub>Rendered directly from extension source with demo data: matched slop replies are hidden silently by default, updating only the borderless counter and nose-star cue on the toolbar icon.</sub>
</p>

> **UI Language Note**: The extension popup, dashboard, and store UI currently ship in Simplified Chinese (`zh_CN`) and Traditional Chinese (`zh_TW`).

---

## Quick Install

After installing, open `https://x.com` to start filtering automatically with the default shared flywheel service (no account registration required).

| Platform / Method | Details | Link |
|---|---|---|
| **Chrome Web Store (Recommended)** | One-click install with default shared blacklist sync and real-time classification | [**Install on Chrome →**](https://chromewebstore.google.com/detail/baku-%E9%9D%99%E8%B2%98-for-x/dkcjdiemeobepaahioaakahjijoigoad) |
| **Microsoft Edge Add-ons (Recommended)** | One-click install for Edge / Chromium desktop browsers | [**Install on Edge →**](https://microsoftedge.microsoft.com/addons/detail/aidahmmeijkeljnfamincjidceplhkje) |
| **Official Site & Interactive Demo** | Product walkthrough, five-stage progression, and FAQ | [**Visit baku.kuhung.me →**](https://baku.kuhung.me/) |
| **Load Unpacked from Source** | Clone the repo and load `extension/` via `chrome://extensions/` | [Jump to instructions](#load-unpacked-from-source) |

---

## Design Philosophy & Architecture

After X opened creator revenue sharing, replies flooded with engagement-farming AI comments that echo the parent post with zero new information. Keyword blocklists miss paraphrased templates, and manually opening profiles to block takes too much effort.

Baku's core classifier is powered by **Google Gemini Decisions** ([`gemini-decision-2`](worker/src/aiVerifier.js)) with zero output tokens and no embedding-model retrieval step:

<p align="center">
  <img src="docs/assets/baku-architecture.png" width="760" alt="Baku four-tier filtering and flywheel architecture diagram" />
</p>

1. **Local O(1) Fast-Path ([`extension/src/content.js`](extension/src/content.js) · [`shared.js`](extension/src/shared.js))**: Mounts at `document_start`, isolates X's "Discover more" recommendation feed, and resolves local allow/block lists with zero network requests. Only unseen posts inside the active scan scope (replies and quote posts by default) are batched up to 25 items per request.
2. **Edge Cache & Abuse Protection ([`worker/src/app.js`](worker/src/app.js) · [`flywheelStore.js`](worker/src/flywheelStore.js))**: The Cloudflare Worker checks the shared L2 account `blacklist` (author, retweeter, and quoted handles) and D1 L1 `post_decisions` cache (20,000-row cap with 90-day excerpt pruning), then applies salted SHA-256 IP rate limits and daily quotas before invoking AI inference.
3. **Context-Aware Decision Scoring ([`worker/src/aiVerifier.js`](worker/src/aiVerifier.js))**: Deduplicates `SharedParentPost` context once per thread and sends structured criteria to `gemini-decision-2`:
   - **Slop criteria (`true_description`)**: (1) AI reply and pseudo-expert cadences (fake agreement + elevation, textbook contrast breakdowns, semicolon-structured news summaries, guide templates, em-dash punchlines, artificial follow-up hooks, machine-translated hype); (2) soft-ad pitches and clickbait funnels; (3) mutual-follow / account-farming noise.
   - **Human speech safeguard (`false_description`)**: Short colloquial reactions, direct technical answers, crisp one-sentence opinions or banter, everyday profanity, community memes, blunt rebuttals or questions, `@grok` utility summons, raw first-hand debugging notes, domain-specific academic threads, and normal game/stream/product announcements.
   - **Thresholds & quote attribution**: Uses a single unified threshold `effectiveProb >= 0.45` with a `+0.35` prior score boost for Blue-verified (`VerifiedBlue`) accounts (equivalent to triggering Blue-verified posts at raw `p >= 0.10` while keeping standard unverified users at `p >= 0.45`, with raw `slopProb` preserved for storage and L2 escalation). Quote posts run an extra `choice` check (`OUTER` vs `QUOTED_ONLY`) so humans quoting slop to critique it stay unaffected; missing model decision fields fail open as `ai_fallback_allow` instead of silently counting as clean.
4. **Post-First Escalation & Appeal Calibration (`POST /api/v1/signal`)**: An account escalates to the shared L2 blacklist only after 3 net `SLOP` posts or multi-user quorum plus 3-metric Gemini Decisions account review (`is_slop_account` + `severity >= 2.0`). Any single user **Allow** or **Trust** action restores visibility immediately, demotes auto-escalated accounts back to post-level filtering, and feeds calibration samples back into `flywheel_samples`.

### Data Iteration & Offline Verification Loop

To prevent prompt regressions and noisy-user overfitting, Baku uses a reproducible offline evaluation pipeline:

1. **Idempotent Incremental Sync & Noise Isolation ([`server/src/syncSamples.js`](server/src/syncSamples.js) · `npm run sync:samples`)**: Pulls new `flywheel_samples` from D1 with cursor tracking, atomic writes, and an in-place update refresh window; preserves conflicting report/appeal pairs on the same tweet for human review; isolates external-client burst-hiding sessions via a strict 2-minute sliding window.
2. **Anti-Leakage Split Evaluation ([`server/src/eval.js`](server/src/eval.js) · `npm run eval:suite`)**: Organizes datasets chronologically with zero handle/thread overlap across a read-only regression baseline (`baseline-v1`), tuning set (`dev`), and future unseen holdout (`holdout`). Official scoring accepts `verified` labels only, exits non-zero on missing credentials/empty splits/missing model answers, and reports `N/A` for zero-denominator metrics.
3. **Real-World Base-Rate Check & Threshold Trade-off**: Dispute sets over-represent hard boundary cases, so model and threshold changes are also checked against random recent `ALLOW` replies from production `decision_logs` to measure true timeline false-positive rate before choosing the recall/precision operating point.

> Further production data and evaluation write-ups (Chinese):
> - [Baku Launch Data Review (Part 1): ~18% AI Slop in X Replies, Mitigation & Tuning](https://kuhung.me/posts/baku-ai-slop-data-iteration/) (2027-01-01)
> - [A review for AI slop filter: Baku for X AI slop](https://kuhung.me/posts/a-review-for-ai-slop-baku/) (2026-12-08)

---

## Deployment Modes & Privacy at a Glance

You can switch modes anytime in the dashboard under **Cloud & Model** (`云端与模型`). Everyday classification evaluates individual posts (`TWEET` scope) first, and only escalates an account to the shared blocklist after repeated hits or multi-user review.

| Dimension | Shared Flywheel (Default) | Local-Only Mode | BYOK / Self-Hosted Worker |
|---|---|---|---|
| **Setup** | Zero-config out of the box | Disable shared flywheel in dashboard | Enter your own API key or Worker URL in dashboard |
| **Filtering** | Local lists + shared cloud blacklist + real-time AI classification | Local block/allow lists + manual one-click hide | Local lists + your own model key or private Worker |
| **Default Scan Scope** | Replies & quote posts only (toggleable to all timeline) | Local list matches & manual actions only | Replies & quote posts only (toggleable to all timeline) |
| **Data & Privacy** | Sends only unseen post summaries within active scan scope; IP rate-limiting uses salted SHA-256 digests only | Sends zero tweets or signals externally | Sent only to your configured API endpoint or private Worker (key stays in browser) |
| **Reversibility** | Restore via **Allow** (`放行`) or **Trust** (`信任`); silently calibrates shared lists | Instant local restore | Instant local restore |

> **Local DOM display only**: Baku only hides or masks elements inside your active browser tab. Your X login session, following list, and native X mute/block lists are never touched.

---

## Key Capabilities

- **Silent hide or frosted mask**: Matched posts are hidden by default (`displayMode: 'hide'`). When 5 or more consecutive replies are hidden, a compact expandable notice stays inline so you can inspect them temporarily. You can also switch to a frosted mask (`mask`) and configure toolbar badge styles (`corner`, `count`, or `none`) in the dashboard.
- **One-click hide and contextual controls**: Click the Baku icon injected into any tweet action bar to hide a single post with quick **Block `@author`** and **Undo** options. Right-click or Shift-click the icon for a full menu covering single-post hiding, author blocking, and repost/quote author blocking.
- **Single-post allowlist vs. account trust**: Choose **Allow this post** (`放行此条`) to restore a single tweet without trusting the account, or choose **Trust account** (`信任账号`) to restore all posts from that author and add them to your local whitelist.
- **Five-stage progress and JSON backup**: The popup uses a dark theme and tracks five stages as your local cumulative filtered count grows (`0` / `10` / `100` / `500` / `2,500`). Search recent captures by `@handle` or tweet text and import/export `baku-lists-*.json` backups.
- **Fast-path hydration and Discover-more isolation**: The content script mounts at `document_start` to hide local list hits synchronously without extra network requests, and isolates X's "Discover more" recommendation feed on post detail pages to prevent false reply-context attribution.

<details>
<summary><strong>More Screenshots (One-Click Hide, Five Stages, Dashboard Audit & Cloud Settings)</strong></summary>

<p align="center">
  <img src="docs/assets/store/02-one-click-eat-and-mask.png" width="720" alt="Manual one-click hide and frosted mask mode" />
</p>
<p align="center">
  <img src="docs/assets/store/03-popup-and-stages.png" width="720" alt="Popup recent captures and five-stage progress" />
</p>
<p align="center">
  <img src="docs/assets/store/04-dashboard-audit.png" width="720" alt="Dashboard search, audit, and allowlist controls" />
</p>
<p align="center">
  <img src="docs/assets/store/05-privacy-and-modes.png" width="720" alt="Cloud and model settings in dashboard" />
</p>

</details>

---

## Load Unpacked from Source

```bash
git clone https://github.com/kuhung/baku-for-x.git
```

1. Open `chrome://extensions/` in Chrome (or `edge://extensions/` in Edge) and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension` directory in this repository.
3. Open `https://x.com`.

---

## Self-Hosted Backend (Cloudflare Worker)

`worker/` shares the exact same classification core as the local Node server and runs on a free Cloudflare account:

```bash
# 1. Create a D1 database and apply the schema (copy database_id into wrangler.toml)
npx wrangler@4 d1 create anti-slop-db
npx wrangler@4 d1 execute anti-slop-db --remote --file=worker/schema.sql --yes

# 2. Configure the AI classifier secret
npx wrangler@4 secret put GEMINI_API_KEY
# (Optional) Configure a custom salt for IP rate-limit digests
npx wrangler@4 secret put IP_HASH_SALT

# 3. Deploy
npx wrangler@4 deploy
```

Paste your deployed Worker URL into the extension dashboard under **Cloud & Model**. If you repackage the extension for custom distribution, update `DEFAULT_FLYWHEEL_URL` in [`extension/src/shared.js`](extension/src/shared.js) and `host_permissions` in [`extension/manifest.json`](extension/manifest.json).

---

<details>
<summary><strong>Local Development, Tests & Evaluation (Node.js >= 22.5)</strong></summary>

The local Node adapter runs over built-in `node:sqlite`; see [`docs/api-spec.md`](docs/api-spec.md) for endpoint details:

```bash
cp .env.example .env
npm start            # Listens on http://127.0.0.1:8787 by default
```

Common test and evaluation commands:

```bash
npm test                     # Run all extension and server unit tests
npm run pack                 # Verify versions, locales, copy rules, and build dist/*.zip
npm run eval                 # Inspect local sample distribution (or replay with API key)
npm run eval -- --remote     # Pull remote D1 samples and stats
npm run logs                 # Inspect recent remote decision audit logs
```

</details>

<details>
<summary><strong>Repository Structure & Documentation</strong></summary>

- **Extension**: [`extension/`](extension/) (`zh_CN` and `zh_TW` locales)
- **Backend**: [`worker/`](worker/) (Cloudflare Worker + D1), [`server/`](server/) (local Node + `node:sqlite` adapter)
- **Website**: [`site/`](site/) (hosted at [baku.kuhung.me](https://baku.kuhung.me/))
- **Docs & Assets**: [`docs/api-spec.md`](docs/api-spec.md) · [`docs/brand-guidelines.md`](docs/brand-guidelines.md) · [`docs/store-listing.md`](docs/store-listing.md) · [`CHANGELOG.md`](CHANGELOG.md)

</details>

---

## More Projects & License

- **Official Website & Demo**: [baku.kuhung.me](https://baku.kuhung.me/)
- **More from the author**: [kuhung.me](https://kuhung.me/)
- Licensed under the [MIT License](LICENSE).
