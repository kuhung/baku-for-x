<div align="center">

<img src="docs/assets/baku-icon.png" width="84" alt="Baku for X Slop icon" />

# Baku for X Slop (静貘 · Baku)

**Baku is a Chrome and Edge extension that quietly hides AI template replies, slop, and promo bait across X timelines and replies. Install and open x.com, MIT open source.**

Open a thread on X and the top replies are often blue-checked AI templates: "Deeply agree!", "Incredible insight!", and "Reply '1' for my playbook." Useful replies get pushed down. Baku hides these templated replies automatically so you can read real conversations.

[简体中文](README.md) | English

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/baku-%E9%9D%99%E8%B2%98-for-x/dkcjdiemeobepaahioaakahjijoigoad)
[![Microsoft Edge](https://img.shields.io/badge/Edge%20Add--ons-Install-0078D7?logo=microsoftedge&logoColor=white)](https://microsoftedge.microsoft.com/addons/detail/aidahmmeijkeljnfamincjidceplhkje)
[![Website: baku.kuhung.me](https://img.shields.io/badge/Website-baku.kuhung.me-1D63DC)](https://baku.kuhung.me/)
[![Version: v0.2.5.2](https://img.shields.io/badge/Version-v0.2.5.2-111418)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[Quick Install](#quick-install) · [Visual Preview](#visual-preview) · [Everyday Use](#everyday-use) · [Why Now](#why-now) · [Live Observations](#live-observations--data-reviews) · [Privacy & Modes](#privacy--three-ways-to-run) · [For Developers](#for-developers)

</div>

---

## Quick Install

Install the extension and open `https://x.com`. It connects to the shared service out of the box and checks reply threads and quote posts first, with no account or API key required.

| Option | Details | Link |
|---|---|---|
| **Chrome Web Store (Recommended)** | Install from the Chrome Web Store and open `x.com` | [**Install on Chrome →**](https://chromewebstore.google.com/detail/baku-%E9%9D%99%E8%B2%98-for-x/dkcjdiemeobepaahioaakahjijoigoad) |
| **Microsoft Edge Add-ons (Recommended)** | Install from Edge Add-ons for Edge and Chromium desktop browsers | [**Install on Edge →**](https://microsoftedge.microsoft.com/addons/detail/aidahmmeijkeljnfamincjidceplhkje) |
| **Official Site Demo** | Try an interactive X reply filtering demo in your browser first | [**Visit baku.kuhung.me →**](https://baku.kuhung.me/) |
| **Load Unpacked from Source** | Audit the code or test local changes | [View setup steps](#load-unpacked-from-source) |

<details id="load-unpacked-from-source">
<summary><strong>Load Unpacked from Source (Chrome / Edge Developer Mode)</strong></summary>

```bash
git clone https://github.com/kuhung/baku-for-x.git
```

1. Open `chrome://extensions/` in Chrome (or `edge://extensions/` in Edge) and enable **Developer mode**.
2. Click **Load unpacked** and select the [`extension/`](extension/) folder in this repository.
3. Open `https://x.com`.

</details>

---

## Visual Preview

<p align="center">
  <img src="docs/assets/baku-x-before-after-light-en.png" width="780" alt="Before and after comparison of Baku filtering X replies" />
</p>
<p align="center">
  <sub>X reply section before and after enabling Baku (demo data): AI template replies and promo bait hide automatically while human replies and the Baku action-bar icon remain in place.</sub>
</p>

The popup shows whether this page is being checked, paused, or running on local rules only, and lets you restore the latest 3 hidden replies right away. The dashboard lets you search hidden history, manage allow/block lists, and switch modes. *(The extension popup and dashboard currently ship in Simplified Chinese.)*

<table>
  <tr>
    <td width="33%" align="center" valign="top">
      <img src="site/public/assets/popup-light-v025.png" alt="Baku popup showing page status and recent hidden replies" />
      <br />
      <sub><b>Popup</b>: check current page status and allow any of the latest 3 hidden replies</sub>
    </td>
    <td width="67%" align="center" valign="top">
      <img src="site/public/assets/dashboard-light-v025.png" alt="Baku dashboard with searchable history and list controls" />
      <br />
      <sub><b>Dashboard</b>: search hidden history by handle or text, manage lists, and change settings</sub>
    </td>
  </tr>
</table>

---

## Everyday Use

| Situation on X | What Baku Does | What You See |
|---|---|---|
| **AI templates and promo links at the top** | Hides matched slop directly on the home feed and sparse replies; on thread detail pages, 5 or more consecutive hidden replies collapse into one expandable notice | Uninterrupted threads with an inline toggle if you want to check hidden replies |
| **Want to inspect filtered replies inline** | Switch to mask mode in Dashboard Settings to keep the post's original height under a light cover labeled `已遮罩 · 点击查看` | The original post stays in place; click to expand or mark **Not Slop** |
| **Spot a missed slop reply** | Click the Baku icon in any tweet action bar to hide that post with **Block `@author`** and **Undo** options; right-click or Shift-click opens the full menu | Clean up stray replies without leaving the thread, including repost or quoted authors |
| **False positive on a real reply** | Click **Allow** in the popup or dashboard to restore just that post, or **Trust** to restore all posts from that account and add it to your local whitelist | Single-post appeals stay scoped to one tweet while keeping repeated slop filtered |
| **Backup lists or adjust toolbar counter** | Import or export `baku-lists-*.json` backups in the dashboard, and choose whether the toolbar icon shows a number, badge, or icon only | Carry your local allow and block lists across browsers |

---

## Why Now

After X introduced creator revenue sharing, reply sections filled with templated replies that paraphrase the parent post or tack on tool and referral links. Because they rarely repeat exact banned words, keyword mute lists miss them, while opening profiles to block manually keeps pulling you out of reading.

Blocking whole accounts aggressively can also hide a real person over one offhand reply. Baku evaluates and hides matching posts one by one first, adds an account to the shared blocklist only after repeated hits or review by multiple people, and lets you restore any reply in one click.

---

## Live Observations & Data Reviews

Across **15,022** live reply checks over 9 full days (`2026-12-23` to `2026-12-31`), combined with sampled re-checks of allowed replies, AI slop is estimated at **10%–18%** of X replies. Among missed December slop samples, **92.0% (81 / 88)** came from Blue-verified accounts.

Before updating rules or score thresholds, changes are tested on time-split samples that were excluded from tuning, alongside sampled allowed replies, to check that normal human replies stay untouched.

Full data methodology and threshold write-ups (Chinese):

- [Baku Launch Data Review (Part 1): ~18% AI Slop in X Replies, Mitigation & Tuning](https://kuhung.me/posts/baku-ai-slop-data-iteration/) (2027-01-01)
- [A review for AI slop filter: Baku for X AI slop](https://kuhung.me/posts/a-review-for-ai-slop-baku/) (2026-12-08)

---

## Privacy & Three Ways to Run

Switch operating modes anytime in Dashboard **Settings**:

| Item | Shared Service (Default) | Local-Only Mode | Your Own API Key / Self-Hosted Worker |
|---|---|---|---|
| **Setup** | Install and open `x.com`, no setup needed | Toggle off the shared service switch | Open advanced settings and enter your API key or Worker URL |
| **What Runs** | Local lists + shared blocklist + cloud slop check | Local allow/block lists + manual one-click hide | Local lists + direct model calls or your private backend |
| **Default Scope** | Replies and quote posts (switchable to full timeline) | Local list hits and manual hides | Replies and quote posts (switchable to full timeline) |
| **Where Data Goes** | Sends only unseen post excerpts within active scan scope; the server stores a one-way IP fingerprint for rate limits, not the raw IP | Sends zero tweets or signals outside your browser | Sent only to your configured endpoint or Worker (keys stay in browser storage) |
| **How to Undo** | Click **Allow** to restore immediately and refine shared lists | Instant local restore | Instant local restore |

> **Active tab display only**: Baku only changes what you see in the current X tab. Your login, follows, and native X mute/block lists stay as they are. See the full [Privacy Policy](https://kuhung.me/baku-privacy/).

---

## For Developers

<details>
<summary><strong>How It Works & Timeline Stabilization Details</strong></summary>

### Four-Step Pipeline

```mermaid
flowchart LR
    A["1. Check local lists\nextension/src/content.js\nSync local allow/block match"] -->|"Unseen"| B["2. Check shared blocklist & cache\nworker/src/app.js\nReuse past decisions · rate limits"]
    B -->|"Cache miss"| C["3. Cloud slop classification\nworker/src/aiVerifier.js\nRead parent post once · isolate quotes"]
    C -->|"Post verdict"| D["4. Hide or mask on page\nSilent hide / optional cover\nAllow & hide signals update lists"]
```

1. **Local lists first ([`extension/src/content.js`](extension/src/content.js) · [`shared.js`](extension/src/shared.js))**: Mounts at `document_start` so posts already on your allow/block list or session cache are handled immediately with zero server requests, while isolating X's "Discover more" recommendation feed on status pages from reply context.
2. **Shared blocklist & decision cache ([`worker/src/app.js`](worker/src/app.js) · [`flywheelStore.js`](worker/src/flywheelStore.js))**: The Cloudflare Worker checks the shared L2 account `blacklist` (author, retweeter, and quoted handles) and D1 post cache (`post_decisions`), then applies salted SHA-256 IP rate limits and daily global caps before model inference.
3. **Parent context & quote separation ([`worker/src/aiVerifier.js`](worker/src/aiVerifier.js))**: Deduplicates parent-post context once per thread and asks a lightweight cloud decision model for a score and quote attribution only (see [`worker/src/aiVerifier.js`](worker/src/aiVerifier.js) and [`docs/api-spec.md`](docs/api-spec.md) for exact model IDs, thresholds, and Blue-verified prior weights):
   - **Slop patterns**: Pseudo-expert AI templates (fake agreement + punchline, structured contrast breakdowns, forced follow-up hooks), empathy-then-pitch soft ads, and mutual-follow account-farming noise.
   - **Human speech safeguards**: Short colloquial reactions, direct technical answers, crisp one-sentence opinions or banter, everyday profanity, community memes, utility calls like `@grok`, first-hand debugging logs, and genuine announcements.
   - **Quote separation**: Distinguishes `OUTER` vs `QUOTED_ONLY` slop so normal replies quoting a spam post stay visible.
4. **Post-first handling & shared list calibration (`POST /api/v1/signal`)**: Accounts join the shared blocklist only after repeated high-confidence hits or multi-user review. Any single **Allow** or **Trust** action restores visibility immediately, returns auto-escalated accounts to post-level checks, and records samples for offline review.

### Keeping the Timeline Steady ([`docs/x-anti-jitter-sota.md`](docs/x-anti-jitter-sota.md))

Hiding a reply does not make the posts below jump:

- **Fade opacity, then atomic hide**: Asynchronous matches and manual hides fade via compositor `opacity` without changing layout height, then switch atomically to `display: none` (while matches above or crossing the top edge hide immediately), clearing nested host wrappers to `0px` to avoid repeated `ResizeObserver` reflows.
- **Natural-height mask**: Mask mode uses an `absolute` overlay (`inset: 0`) with `overflow-anchor: none` and `inert` so post height never changes.
- **Pre-paint scroll compensation**: A `MutationObserver` on the anchor `cellInnerDiv.style` intercepts X's async `translateY` updates before browser paint using document-absolute coordinates (`rect.top + scrollY`), while re-verifying live `tweetId` values against virtual-list node recycling.

</details>

<details>
<summary><strong>Self-Hosted Cloudflare Worker, Local Dev & Repository Map (Node.js >= 22.5)</strong></summary>

### Deploy Your Own Cloudflare Worker

[`worker/`](worker/) shares the exact same backend core as the local Node adapter and runs on a free Cloudflare account:

```bash
# 1. Create a D1 database and apply the schema (add the returned database_id to wrangler.toml)
npx wrangler@4 d1 create anti-slop-db
npx wrangler@4 d1 execute anti-slop-db --remote --file=worker/schema.sql --yes

# 2. Configure classifier secret (env var name: GEMINI_API_KEY)
npx wrangler@4 secret put GEMINI_API_KEY
# (Optional) Configure a custom salt for IP rate-limit digests
npx wrangler@4 secret put IP_HASH_SALT

# 3. Deploy
npx wrangler@4 deploy
```

Paste your deployed Worker URL into the dashboard under **Settings → Advanced & Self-Hosted**. If you redistribute custom builds, update `DEFAULT_FLYWHEEL_URL` in [`extension/src/shared.js`](extension/src/shared.js) and `host_permissions` in [`extension/manifest.json`](extension/manifest.json).

### Local Node Server & Evaluation Scripts

The local Node adapter runs over built-in `node:sqlite`; see [`docs/api-spec.md`](docs/api-spec.md) for endpoint details:

```bash
cp .env.example .env
npm start                    # Starts local server on http://127.0.0.1:8787
npm test                     # Runs server, worker, and extension tests (including anti-jitter contracts)
npm run pack                 # Validates versions, locales, copy rules, and builds dist/*.zip
npm run sync:samples         # Incrementally syncs remote feedback samples into local eval sets
npm run eval:suite           # Runs time-split offline evaluation (baseline-v1 / dev / holdout)
npm run logs                 # Inspects recent remote decision audit logs
```

### Repository Structure

- **Extension**: [`extension/`](extension/) (`zh_CN` & `zh_TW` store metadata; popup and dashboard UI currently in Simplified Chinese)
- **Cloudflare Worker Backend**: [`worker/`](worker/) (Cloudflare Worker + D1 schema & handler)
- **Local Server & Eval**: [`server/`](server/) (`node:sqlite` adapter, sample sync, and evaluation runner)
- **Website**: [`site/`](site/) (React + Vite, deployed at [baku.kuhung.me](https://baku.kuhung.me/))
- **Docs**: [`docs/api-spec.md`](docs/api-spec.md) · [`docs/brand-guidelines.md`](docs/brand-guidelines.md) · [`docs/x-anti-jitter-sota.md`](docs/x-anti-jitter-sota.md) · [`docs/store-listing.md`](docs/store-listing.md) · [`CHANGELOG.md`](CHANGELOG.md)

</details>

---

## Install, Contributing & License

- **Install**: [Chrome Web Store](https://chromewebstore.google.com/detail/baku-%E9%9D%99%E8%B2%98-for-x/dkcjdiemeobepaahioaakahjijoigoad) · [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/aidahmmeijkeljnfamincjidceplhkje) · [Official Website baku.kuhung.me](https://baku.kuhung.me/)
- **Privacy & Author**: [Privacy Policy](https://kuhung.me/baku-privacy/) · [kuhung.me](https://kuhung.me/)
- **Contributing**: Issues with missed or falsely hidden examples and pull requests are welcome. For changes to [`extension/src/content.js`](extension/src/content.js) or [`content.css`](extension/src/content.css), read [`docs/x-anti-jitter-sota.md`](docs/x-anti-jitter-sota.md) first; run `npm test` and `npm run pack` before submitting a PR.
- **License**: [MIT License](LICENSE)
