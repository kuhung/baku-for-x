(function () {
  if (typeof window.__antislopCleanup === 'function') {
    try {
      window.__antislopCleanup();
    } catch {
      // ignore stale cleanup failure
    }
  }

  const {
    DEFAULT_FLYWHEEL_URL,
    normalizeSettings,
    resolveFlywheelUrl,
    extractTweetData,
    evaluateLocalRules,
    shouldQueryAiClassifier,
    isDiscoverMoreHeadingText,
    normalizeDisplayMode,
    normalizeHandle,
    sendMessage,
    el,
  } = window.AntiSlopShared;

  const ARTICLE_SELECTOR = 'article[data-testid="tweet"], article[role="article"]';
  const MAX_LOCAL_VERDICT_CACHE = 1500;
  const VERDICT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
  const MAX_SESSION_ACCOUNTS = 500;
  const MAX_REPORTED_INTERCEPT_IDS = 4000;
  const AI_QUEUE_DEBOUNCE_MS = 60;
  const LOCAL_INTERCEPT_DEBOUNCE_MS = 250;
  const FALLBACK_SCAN_DEBOUNCE_MS = 150;
  const AUTO_COLLAPSE_MS = 120;
  const EAT_FADE_DELAY_MS = 440;
  const EAT_FINISH_DELAY_MS = 580;

  const getExtUrl = (path) =>
    typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.getURL === 'function'
      ? chrome.runtime.getURL(path)
      : '';
  const ASSET_URLS = {
    triggerIdle: getExtUrl('assets/baku-trigger-idle.png'),
    triggerAlert: getExtUrl('assets/baku-trigger-alert.png'),
    eatSprite: getExtUrl('assets/baku-eat-sprite.png'),
    toastMunch: getExtUrl('assets/baku-toast-munch.webp'),
  };

  let currentSettings = normalizeSettings();
  let effectiveFlywheelUrl = resolveFlywheelUrl(currentSettings, DEFAULT_FLYWHEEL_URL);
  let localRulesReady = false;
  let rawRemoteBlacklist = new Set();
  let rawLocalBlacklist = new Set();
  const localLists = {
    whitelistSet: new Set(),
    blacklistSet: new Set(),
    sessionAccountsSet: new Set(),
    blockedTweetsSet: new Set(),
    allowedTweetsSet: new Set(),
  };
  const localVerdictCache = new Map();
  const reportedLocalInterceptIds = new Set();
  const localInterceptQueue = new Map();

  const processedArticles = new WeakMap();
  const eatingControllers = new WeakMap();
  const autoCollapsingControllers = new WeakMap();
  const userExpandedTweetIds = new Set();
  const userMaskedTweetIds = new Set();
  const pageFilteredTweetIds = new Set();
  const activeAiBatches = new Set();
  let hasCompletedScan = false;
  let activeStabilization = null;
  let lastWrittenScrollY = null;

  let pendingQueue = new Map();
  let flushTimer = null;
  let scanTimer = null;
  let localInterceptTimer = null;
  let activeToastTimer = null;
  let lastPathname = window.location.pathname;
  let lastSyncedBadgeCount = -1;
  let activeFloatingMenuKey = null;
  let activeFloatingMenuAnchor = null;
  let cachedFocalPost = null;
  let cachedFocalArticleEl = null;
  let cachedDiscoverMoreEl = null;
  let cachedDiscoverMorePos = null;
  let cachedSelfHandle = '';
  let lastThemeAttr = '';
  let bodyThemeObserver = null;

  function isDecisionAllowed(result) {
    return !result || result.verdict === 'ALLOW';
  }

  const toHandleSet = (arr) => new Set((Array.isArray(arr) ? arr : []).map(normalizeHandle).filter(Boolean));
  const toIdSet = (arr) => new Set((Array.isArray(arr) ? arr : []).filter(Boolean).map(String));

  function rebuildEffectiveBlacklist() {
    const next = new Set();
    for (const h of rawRemoteBlacklist) {
      if (!localLists.whitelistSet.has(h)) next.add(h);
    }
    for (const h of rawLocalBlacklist) {
      if (!localLists.whitelistSet.has(h)) next.add(h);
    }
    localLists.blacklistSet = next;
  }

  function applyLocalListsSnapshot({
    settings = null,
    effectiveFlywheelUrl: nextUrl = null,
    remoteBlacklist = null,
    localBlacklist = null,
    whitelist = null,
    blockedTweets = null,
    allowedTweets = null,
  } = {}) {
    if (settings) {
      currentSettings = normalizeSettings(settings);
      effectiveFlywheelUrl =
        typeof nextUrl === 'string' ? nextUrl : resolveFlywheelUrl(currentSettings, DEFAULT_FLYWHEEL_URL);
    }
    if (remoteBlacklist !== null) rawRemoteBlacklist = toHandleSet(remoteBlacklist);
    if (localBlacklist !== null) rawLocalBlacklist = toHandleSet(localBlacklist);
    if (whitelist !== null) localLists.whitelistSet = toHandleSet(whitelist);
    if (blockedTweets !== null) localLists.blockedTweetsSet = toIdSet(blockedTweets);
    if (allowedTweets !== null) localLists.allowedTweetsSet = toIdSet(allowedTweets);
    rebuildEffectiveBlacklist();
  }

  function readLocalVerdict(tweetId) {
    if (!tweetId) return null;
    const key = String(tweetId);
    const entry = localVerdictCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      localVerdictCache.delete(key);
      return null;
    }
    localVerdictCache.delete(key);
    localVerdictCache.set(key, entry);
    return entry.value;
  }

  function writeLocalVerdict(tweetId, value, expiresAt = Date.now() + VERDICT_CACHE_TTL_MS) {
    if (!tweetId || !value) return;
    const exp = Number(expiresAt);
    if (!Number.isFinite(exp) || exp <= Date.now()) return;
    const key = String(tweetId);
    if (localVerdictCache.has(key)) localVerdictCache.delete(key);
    localVerdictCache.set(key, { expiresAt: exp, value });
    while (localVerdictCache.size > MAX_LOCAL_VERDICT_CACHE) {
      localVerdictCache.delete(localVerdictCache.keys().next().value);
    }
  }

  function clearLocalVerdict({ tweetId = null, handle = '' } = {}) {
    if (tweetId) localVerdictCache.delete(String(tweetId));
    const norm = normalizeHandle(handle);
    if (norm) {
      localLists.sessionAccountsSet.delete(norm);
      for (const [k, entry] of Array.from(localVerdictCache.entries())) {
        if (
          normalizeHandle(entry?.value?.handle) === norm ||
          normalizeHandle(entry?.value?.matchedHandle) === norm
        ) {
          localVerdictCache.delete(k);
        }
      }
    }
  }

  function addLocalSessionAccount(handle) {
    const norm = normalizeHandle(handle);
    if (!norm) return;
    localLists.sessionAccountsSet.delete(norm);
    localLists.sessionAccountsSet.add(norm);
    while (localLists.sessionAccountsSet.size > MAX_SESSION_ACCOUNTS) {
      localLists.sessionAccountsSet.delete(localLists.sessionAccountsSet.values().next().value);
    }
  }

  function canQueryAi(item) {
    if (!shouldQueryAiClassifier(item, currentSettings.aiScanScope)) return false;
    const hasByok = Boolean(currentSettings.aiEnabled && currentSettings.aiApiKey);
    return hasByok || Boolean(effectiveFlywheelUrl);
  }

  function readStorageLocal(keys) {
    return new Promise((resolve) => {
      try {
        const localArea = typeof chrome !== 'undefined' ? chrome.storage?.local : null;
        if (!localArea || typeof localArea.get !== 'function') {
          resolve({});
          return;
        }
        localArea.get(keys, (res) => {
          resolve(chrome.runtime?.lastError || !res || typeof res !== 'object' ? {} : res);
        });
      } catch {
        resolve({});
      }
    });
  }

  async function hydrateFromLocalStorage() {
    const hasLocalGet = typeof chrome !== 'undefined' && typeof chrome.storage?.local?.get === 'function';
    if (!hasLocalGet) return false;
    const res = await readStorageLocal([
      'antislop_settings',
      'antislop_blacklist',
      'antislop_local_blacklist',
      'antislop_whitelist',
      'antislop_blocked_tweets',
      'antislop_allowed_tweets',
    ]);
    applyLocalListsSnapshot({
      settings: res.antislop_settings || null,
      remoteBlacklist: res.antislop_blacklist || [],
      localBlacklist: res.antislop_local_blacklist || [],
      whitelist: res.antislop_whitelist || [],
      blockedTweets: res.antislop_blocked_tweets || [],
      allowedTweets: res.antislop_allowed_tweets || [],
    });
    localRulesReady = true;
    return true;
  }

  async function hydrateFromSnapshot() {
    const snap = await sendMessage({ type: 'GET_CLIENT_SNAPSHOT' });
    if (snap && snap.settings) {
      applyLocalListsSnapshot(snap);
      localLists.sessionAccountsSet = toHandleSet(snap.sessionAccounts);
      localVerdictCache.clear();
      if (Array.isArray(snap.verdictCache)) {
        for (const pair of snap.verdictCache) {
          if (Array.isArray(pair) && pair[0] && pair[1]?.value) {
            writeLocalVerdict(pair[0], pair[1].value, pair[1].expiresAt);
          }
        }
      }
      localRulesReady = true;
      return true;
    }
    localRulesReady = true;
    return false;
  }

  function flushLocalInterceptQueue() {
    localInterceptTimer = null;
    if (localInterceptQueue.size === 0 || !currentSettings.enabled) return;
    const entries = Array.from(localInterceptQueue.values());
    localInterceptQueue.clear();
    sendMessage({ type: 'RECORD_LOCAL_INTERCEPTS', entries });
  }

  function enqueueLocalInterceptReport(item, result) {
    if (!currentSettings.enabled || !item?.tweetId || !result || result.verdict !== 'SLOP') return;
    const idStr = String(item.tweetId);
    if (reportedLocalInterceptIds.has(idStr)) return;
    reportedLocalInterceptIds.add(idStr);
    while (reportedLocalInterceptIds.size > MAX_REPORTED_INTERCEPT_IDS) {
      reportedLocalInterceptIds.delete(reportedLocalInterceptIds.values().next().value);
    }
    if (!localInterceptQueue.has(idStr)) {
      localInterceptQueue.set(idStr, { item, result });
    }
    if (!localInterceptTimer) {
      localInterceptTimer = setTimeout(flushLocalInterceptQueue, LOCAL_INTERCEPT_DEBOUNCE_MS);
    }
  }

  function removeArticleFromPendingQueue(articleEl) {
    if (!articleEl || pendingQueue.size === 0) return;
    for (const [key, entry] of Array.from(pendingQueue.entries())) {
      if (entry.articleEl === articleEl) {
        pendingQueue.delete(key);
      }
    }
  }

  function detectTheme() {
    try {
      if (typeof getComputedStyle !== 'function') return 'dim';
      for (const target of [document.body, document.documentElement]) {
        if (!target) continue;
        const bg = getComputedStyle(target).backgroundColor || '';
        const nums = bg.match(/[\d.]+/g);
        if (!nums || nums.length < 3) continue;
        if (nums.length >= 4 && Number(nums[3]) === 0) continue;
        const r = Number(nums[0]);
        const g = Number(nums[1]);
        const b = Number(nums[2]);
        const lum = (r * 299 + g * 587 + b * 114) / 1000;
        return lum > 160 ? 'light' : r < 10 && g < 10 ? 'lights-out' : 'dim';
      }
    } catch {
      // ignore
    }
    return 'dim';
  }

  function syncThemeAttr() {
    const next = detectTheme();
    if (next === lastThemeAttr) return;
    lastThemeAttr = next;
    document.documentElement?.setAttribute?.('data-antislop-theme', next);
  }

  function attachBodyThemeObserver() {
    if (bodyThemeObserver || !document.body || typeof MutationObserver !== 'function') return;
    syncThemeAttr();
    bodyThemeObserver = new MutationObserver(() => syncThemeAttr());
    bodyThemeObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['style', 'class'],
    });
  }

  function preloadAssets() {
    if (typeof Image !== 'function') return;
    for (const url of [ASSET_URLS.triggerIdle, ASSET_URLS.triggerAlert]) {
      if (!url) continue;
      try {
        const img = new Image();
        img.src = url;
      } catch {
        // ignore
      }
    }
  }

  function detectSelfHandle() {
    if (cachedSelfHandle) return cachedSelfHandle;
    const switcher = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
    if (switcher) {
      for (const sp of switcher.querySelectorAll('span')) {
        const txt = (sp.textContent || '').trim();
        if (txt.startsWith('@') && txt.length > 1 && txt.length <= 32) {
          cachedSelfHandle = normalizeHandle(txt);
          return cachedSelfHandle;
        }
      }
    }
    const profileLink = document.querySelector('[data-testid="AppTabBar_Profile_Link"]');
    const m = (profileLink?.getAttribute?.('href') || '').match(/^\/([A-Za-z0-9_]{1,30})\/?$/);
    if (m) {
      cachedSelfHandle = normalizeHandle(m[1]);
      return cachedSelfHandle;
    }
    return '';
  }

  function getFocalTweetId() {
    const m = (window.location.pathname || '').match(/^\/(?:i\/web|[A-Za-z0-9_]{1,30})\/status\/(\d+)/i);
    return m ? m[1] : null;
  }

  function computeFingerprint(item) {
    return [
      item.tweetId || '',
      item.handle || '',
      item.retweeterHandle || '',
      item.quotedHandle || '',
      item.isReply ? '1' : '0',
      (item.text || '').length,
      (item.quotedText || '').length,
    ].join('|');
  }

  function isSameTweetNode(prevItem, nextItem) {
    if (!prevItem || !nextItem) return false;
    const idA = String(prevItem.tweetId || '');
    const idB = String(nextItem.tweetId || '');
    if (idA && idB && idA === idB) return true;
    const isDomA = idA.startsWith('dom_');
    const isDomB = idB.startsWith('dom_');
    if (isDomA !== isDomB) {
      const hA = normalizeHandle(prevItem.handle);
      const hB = normalizeHandle(nextItem.handle);
      if (hA && hB && hA === hB) return true;
    }
    return false;
  }

  function cancelAutoCollapse(articleEl) {
    if (!articleEl) return;
    const ctrl = autoCollapsingControllers.get(articleEl);
    if (ctrl) {
      ctrl.cancelled = true;
      if (ctrl.rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(ctrl.rafId);
      }
      if (ctrl.timerId) clearTimeout(ctrl.timerId);
      autoCollapsingControllers.delete(articleEl);
    }
    articleEl.classList?.remove?.('antislop-auto-collapsing');
    if (articleEl.getAttribute?.('data-antislop-state') === 'collapsing') {
      articleEl.removeAttribute('data-antislop-state');
    }
  }

  function cancelEatingAnimation(articleEl) {
    if (!articleEl) return;
    const ctrl = eatingControllers.get(articleEl);
    if (ctrl) {
      ctrl.cancelled = true;
      ctrl.cleanupScrollWatch?.();
      for (const timerId of ctrl.timers) clearTimeout(timerId);
      eatingControllers.delete(articleEl);
    }
    articleEl.classList?.remove?.('antislop-eating-collapsing');
    if (articleEl.getAttribute?.('data-antislop-state') === 'eating') {
      articleEl.removeAttribute('data-antislop-state');
    }
    articleEl.querySelectorAll(':scope > .antislop-eat-stage').forEach((n) => n.remove());
  }

  function blurFocusInside(elNode) {
    const active = document.activeElement;
    if (active && elNode?.contains?.(active) && typeof active.blur === 'function') {
      active.blur();
    }
  }

  function setArticleChildrenInert(articleEl) {
    for (const child of Array.from(articleEl.children || [])) {
      if (child.classList?.contains?.('antislop-mask-overlay') || child.classList?.contains?.('antislop-eat-stage')) {
        continue;
      }
      if (child.getAttribute?.('data-antislop-masked-inert') === '1') continue;
      child.setAttribute?.('data-antislop-prev-inert', child.inert ? '1' : '0');
      const prevAria = child.getAttribute?.('aria-hidden');
      if (prevAria !== null && prevAria !== undefined) {
        child.setAttribute?.('data-antislop-prev-aria', prevAria);
      }
      child.inert = true;
      child.setAttribute?.('aria-hidden', 'true');
      child.setAttribute?.('data-antislop-masked-inert', '1');
    }
  }

  function restoreArticleChildrenInert(articleEl) {
    articleEl.querySelectorAll(':scope > [data-antislop-masked-inert="1"]').forEach((child) => {
      child.inert = child.getAttribute('data-antislop-prev-inert') === '1';
      const prevAria = child.getAttribute('data-antislop-prev-aria');
      if (prevAria !== null && prevAria !== undefined) child.setAttribute('aria-hidden', prevAria);
      else child.removeAttribute('aria-hidden');
      child.removeAttribute('data-antislop-prev-inert');
      child.removeAttribute('data-antislop-prev-aria');
      child.removeAttribute('data-antislop-masked-inert');
    });
  }

  function restoreArticle(articleEl) {
    cancelEatingAnimation(articleEl);
    cancelAutoCollapse(articleEl);
    articleEl.removeAttribute('data-antislop-state');
    restoreArticleChildrenInert(articleEl);
    articleEl.querySelectorAll(':scope > .antislop-mask-overlay').forEach((n) => n.remove());
    articleEl
      .querySelectorAll('.antislop-report-wrap[data-antislop-expanded-controls="1"]')
      .forEach((n) => n.remove());
  }

  function syncBadgeCount() {
    const nextCount = currentSettings.enabled ? pageFilteredTweetIds.size : 0;
    if (nextCount === lastSyncedBadgeCount) return;
    lastSyncedBadgeCount = nextCount;
    sendMessage({ type: 'UPDATE_BADGE', count: nextCount });
  }

  function shouldCompletelyHide(item, result) {
    if (normalizeDisplayMode(currentSettings.displayMode) !== 'hide') return false;
    if (item?.tweetId && userMaskedTweetIds.has(item.tweetId)) return false;
    const focalTweetId = getFocalTweetId();
    if (focalTweetId && item && String(item.tweetId || '') === focalTweetId) return false;

    const pathMatch = (window.location.pathname || '').match(
      /^\/([A-Za-z0-9_]{1,30})(?:\/(?:with_replies|highlights|media|likes))?\/?$/i
    );
    if (pathMatch) {
      const profileHandle = normalizeHandle(pathMatch[1]);
      if (
        profileHandle &&
        (profileHandle === normalizeHandle(item?.handle) ||
          profileHandle === normalizeHandle(result?.matchedHandle))
      ) {
        return false;
      }
    }
    return true;
  }

  function itemMatchesHandle(item, targetHandle) {
    const norm = normalizeHandle(targetHandle);
    if (!item || !norm) return false;
    return (
      normalizeHandle(item.handle) === norm ||
      normalizeHandle(item.retweeterHandle) === norm ||
      normalizeHandle(item.quotedHandle) === norm
    );
  }

  function closeFloatingMenu({ restoreFocus = false } = {}) {
    document.querySelectorAll('.antislop-floating-menu').forEach((n) => n.remove());
    if (activeFloatingMenuAnchor) {
      activeFloatingMenuAnchor.setAttribute('aria-expanded', 'false');
      if (restoreFocus && activeFloatingMenuAnchor.isConnected) {
        activeFloatingMenuAnchor.focus({ preventScroll: true });
      }
      activeFloatingMenuAnchor = null;
    }
    activeFloatingMenuKey = null;
  }

  function openFloatingMenu(anchorEl, options, menuKey = '') {
    const wasSame = menuKey && activeFloatingMenuKey === menuKey;
    closeFloatingMenu();
    if (wasSame) return;

    activeFloatingMenuKey = menuKey || `menu_${Date.now()}`;
    activeFloatingMenuAnchor = anchorEl;
    if (anchorEl) {
      anchorEl.setAttribute('aria-haspopup', 'menu');
      anchorEl.setAttribute('aria-expanded', 'true');
    }
    syncThemeAttr();

    const menuItems = [];
    const menu = el(
      'div',
      { className: 'antislop-floating-menu', attrs: { 'data-antislop-ui': '1', role: 'menu' } },
      options.map((opt) => {
        const itemBtn = el(
          'button',
          {
            type: 'button',
            className: opt.danger ? 'is-danger' : '',
            attrs: { role: 'menuitem' },
            onClick: async (e) => {
              e.preventDefault();
              e.stopPropagation();
              closeFloatingMenu();
              await opt.onClick();
            },
          },
          [opt.label, opt.sub ? el('span', { className: 'antislop-menu-sub', text: opt.sub }) : null]
        );
        menuItems.push(itemBtn);
        return itemBtn;
      })
    );

    menu.addEventListener('keydown', (e) => {
      if (!menuItems.length) return;
      const curIdx = menuItems.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        menuItems[(curIdx + 1) % menuItems.length].focus({ preventScroll: true });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        menuItems[(curIdx - 1 + menuItems.length) % menuItems.length].focus({ preventScroll: true });
      } else if (e.key === 'Home') {
        e.preventDefault();
        menuItems[0].focus({ preventScroll: true });
      } else if (e.key === 'End') {
        e.preventDefault();
        menuItems[menuItems.length - 1].focus({ preventScroll: true });
      } else if (e.key === 'Tab') {
        closeFloatingMenu();
      }
    });

    (document.body || document.documentElement).appendChild(menu);

    const anchorRect = anchorEl.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const pad = 8;
    const top =
      anchorRect.bottom + 4 + menuRect.height > window.innerHeight - pad
        ? Math.max(pad, anchorRect.top - menuRect.height - 4)
        : anchorRect.bottom + 4;
    let left = anchorRect.right - menuRect.width;
    if (left < pad) left = Math.max(pad, anchorRect.left);
    if (left + menuRect.width > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - menuRect.width - pad);
    }
    menu.style.top = `${Math.round(top)}px`;
    menu.style.left = `${Math.round(left)}px`;
    if (menuItems[0]) menuItems[0].focus({ preventScroll: true });
  }

  function showToast(messageText, actions = [], { mascot = false } = {}) {
    document.querySelectorAll('.antislop-toast').forEach((n) => n.remove());
    if (activeToastTimer) {
      clearTimeout(activeToastTimer);
      activeToastTimer = null;
    }

    const validActions = Array.isArray(actions)
      ? actions.filter((a) => a && a.label && typeof a.onClick === 'function')
      : [];

    let toastHovered = false;
    let toastFocused = false;
    let toast = null;
    const scheduleHide = (delayMs) => {
      if (activeToastTimer) clearTimeout(activeToastTimer);
      activeToastTimer = setTimeout(() => {
        activeToastTimer = null;
        if (!toastHovered && !toastFocused && toast?.isConnected) toast.remove();
      }, delayMs);
    };

    toast = el('div', { className: 'antislop-toast', attrs: { 'data-antislop-ui': '1', role: 'status' } }, [
      mascot && ASSET_URLS.toastMunch
        ? el('img', {
            className: 'antislop-toast-mascot',
            src: ASSET_URLS.toastMunch,
            width: 28,
            height: 28,
            alt: '',
            attrs: { draggable: 'false' },
          })
        : null,
      el('span', { className: 'antislop-toast-text', text: messageText }),
      validActions.length > 0
        ? el(
            'div',
            { className: 'antislop-toast-actions' },
            validActions.map((act) =>
              el('button', {
                type: 'button',
                className: `antislop-toast-btn${act.undo ? ' is-primary' : ''}${act.danger ? ' is-danger' : ''}`,
                text: act.label,
                onClick: (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (activeToastTimer) {
                    clearTimeout(activeToastTimer);
                    activeToastTimer = null;
                  }
                  toast.remove();
                  act.onClick();
                },
              })
            )
          )
        : null,
    ]);

    toast.addEventListener('mouseenter', () => {
      toastHovered = true;
      if (activeToastTimer) {
        clearTimeout(activeToastTimer);
        activeToastTimer = null;
      }
    });
    toast.addEventListener('mouseleave', () => {
      toastHovered = false;
      if (!toastFocused) scheduleHide(2500);
    });
    toast.addEventListener('focusin', () => {
      toastFocused = true;
      if (activeToastTimer) {
        clearTimeout(activeToastTimer);
        activeToastTimer = null;
      }
    });
    toast.addEventListener('focusout', (e) => {
      if (e?.relatedTarget && toast.contains(e.relatedTarget)) return;
      toastFocused = false;
      if (!toastHovered) scheduleHide(2500);
    });

    (document.body || document.documentElement).appendChild(toast);
    scheduleHide(5000);
  }

  function findLiveArticleByTweetId(tweetId, preferredNode = null) {
    const idStr = tweetId ? String(tweetId) : '';
    if (preferredNode?.isConnected) {
      const meta = processedArticles.get(preferredNode);
      const curItem = meta?.item || extractTweetData(preferredNode);
      if (!idStr || (curItem && String(curItem.tweetId || '') === idStr)) {
        return { articleEl: preferredNode, item: curItem || meta?.item || null };
      }
    }
    if (!idStr) return null;
    for (const node of document.querySelectorAll(ARTICLE_SELECTOR)) {
      const meta = processedArticles.get(node);
      const curItem = meta?.item || extractTweetData(node);
      if (curItem && String(curItem.tweetId || '') === idStr) {
        return { articleEl: node, item: curItem };
      }
    }
    return null;
  }

  function restoreArticleAsAllowed(articleEl, item, sourceTag, fingerprint = null) {
    if (item?.tweetId) {
      userExpandedTweetIds.delete(item.tweetId);
      userMaskedTweetIds.delete(item.tweetId);
      pageFilteredTweetIds.delete(item.tweetId);
    }
    restoreArticle(articleEl);
    ensureReportButton(articleEl, item);
    processedArticles.set(articleEl, {
      fingerprint: fingerprint || computeFingerprint(item),
      item,
      result: { verdict: 'ALLOW', scope: 'TWEET', source: sourceTag },
      renderedKey: 'allow',
    });
  }

  function restoreSingleArticle(articleEl, item, sourceTag) {
    if (!articleEl?.isConnected) return;
    withScrollAnchorPreserved(new Set([articleEl]), () => {
      restoreArticleAsAllowed(articleEl, item, sourceTag);
      syncBadgeCount();
      updateHiddenStreakIndicators({ skipStabilize: true });
    });
  }

  function restoreMatchingArticles(normTarget, sourceTag) {
    const targets = [];
    document.querySelectorAll(ARTICLE_SELECTOR).forEach((node) => {
      const meta = processedArticles.get(node);
      const elItem = meta?.item || extractTweetData(node);
      if (elItem && itemMatchesHandle(elItem, normTarget)) {
        targets.push({ node, elItem, fingerprint: meta?.fingerprint });
      }
    });
    if (!targets.length) return;
    withScrollAnchorPreserved(new Set(targets.map((t) => t.node)), () => {
      for (const t of targets) {
        restoreArticleAsAllowed(t.node, t.elItem, sourceTag, t.fingerprint);
      }
      syncBadgeCount();
      updateHiddenStreakIndicators({ skipStabilize: true });
    });
  }

  async function triggerWhitelistRecovery(targetHandle, tweetId, itemSnapshot) {
    const normTarget = normalizeHandle(targetHandle);
    if (!normTarget) return;
    localLists.whitelistSet.add(normTarget);
    rawLocalBlacklist.delete(normTarget);
    rawRemoteBlacklist.delete(normTarget);
    rebuildEffectiveBlacklist();
    if (tweetId) localLists.blockedTweetsSet.delete(String(tweetId));
    clearLocalVerdict({ handle: normTarget, tweetId });

    restoreMatchingArticles(normTarget, 'whitelist');
    const actionPromise = sendMessage({
      type: 'WHITELIST_ACCOUNT',
      payload: { handle: normTarget, tweetId, itemSnapshot },
    });
    showToast(`已信任 @${normTarget}`, [
      {
        label: '撤销',
        undo: true,
        onClick: async () => {
          const res = await actionPromise;
          await sendMessage({
            type: 'UNDO_WHITELIST_ACCOUNT',
            payload: {
              handle: normTarget,
              wasLocalBlacklisted: Boolean(res?.wasLocalBlacklisted),
              wasRemoteBlacklisted: Boolean(res?.wasRemoteBlacklisted),
              entrySnapshots: res?.removedEntries?.length
                ? res.removedEntries
                : itemSnapshot
                  ? [itemSnapshot]
                  : [],
            },
          });
          localLists.whitelistSet.delete(normTarget);
          if (res?.wasLocalBlacklisted) rawLocalBlacklist.add(normTarget);
          if (res?.wasRemoteBlacklisted) rawRemoteBlacklist.add(normTarget);
          rebuildEffectiveBlacklist();
          clearLocalVerdict({ handle: normTarget, tweetId });
          scanTweets({ reapplyOnly: true });
        },
      },
    ]);
    await actionPromise;
  }

  function attachDecisionSnapshot(item, result) {
    if (!item || !result) return item || null;
    return {
      ...item,
      origVerdict: result.verdict || '',
      origSlopProb: result.slopProb ?? null,
      origSource: result.source || '',
    };
  }

  async function triggerAllowSingleTweet(articleEl, item) {
    if (!item?.tweetId) return;
    const idStr = String(item.tweetId);
    const prevResult = processedArticles.get(articleEl)?.result || null;
    const snapshot = attachDecisionSnapshot(item, prevResult);
    localLists.allowedTweetsSet.add(idStr);
    localLists.blockedTweetsSet.delete(idStr);
    clearLocalVerdict({ tweetId: idStr });

    restoreSingleArticle(articleEl, item, 'allowed_tweet');
    const actionPromise = sendMessage({
      type: 'ALLOW_TWEET',
      payload: { tweetId: item.tweetId, itemSnapshot: snapshot },
    });
    showToast('已放行此条推文', [
      {
        label: '撤销',
        undo: true,
        onClick: async () => {
          const res = await actionPromise;
          await sendMessage({
            type: 'UNDO_ALLOW_TWEET',
            payload: { tweetId: item.tweetId, entrySnapshot: res?.removedEntry || item },
          });
          localLists.allowedTweetsSet.delete(idStr);
          clearLocalVerdict({ tweetId: idStr });
          scanTweets({ reapplyOnly: true });
        },
      },
    ]);
    await actionPromise;
  }

  async function triggerUnblockAccount(targetHandle, tweetId) {
    const normTarget = normalizeHandle(targetHandle);
    if (!normTarget) return;
    rawLocalBlacklist.delete(normTarget);
    rawRemoteBlacklist.delete(normTarget);
    rebuildEffectiveBlacklist();
    clearLocalVerdict({ handle: normTarget });

    scanTweets({ reapplyOnly: true });
    await sendMessage({ type: 'UNBLOCK_ACCOUNT', payload: { handle: normTarget, tweetId } });
  }

  async function triggerUnblockTweet(articleEl, item) {
    if (!item?.tweetId) return;
    const idStr = String(item.tweetId);
    localLists.blockedTweetsSet.delete(idStr);
    clearLocalVerdict({ tweetId: idStr });

    const live = findLiveArticleByTweetId(idStr, articleEl);
    if (live?.articleEl) {
      restoreSingleArticle(live.articleEl, live.item || item, 'undo');
    }
    await sendMessage({ type: 'UNBLOCK_TWEET', payload: { tweetId: item.tweetId } });
  }

  async function eatSingleTweetWithAnimation(articleEl, latest) {
    if (!currentSettings.enabled || !latest || !articleEl || eatingControllers.has(articleEl)) return;
    cancelAutoCollapse(articleEl);
    closeFloatingMenu();
    const targetItem = latest;
    const idStr = targetItem.tweetId ? String(targetItem.tweetId) : '';
    if (idStr) {
      userExpandedTweetIds.delete(idStr);
      localLists.blockedTweetsSet.add(idStr);
      localLists.allowedTweetsSet.delete(idStr);
      clearLocalVerdict({ tweetId: idStr });
    }

    const decision = {
      verdict: 'SLOP',
      scope: 'TWEET',
      matchedHandle: targetItem.handle,
      source: 'user_block',
    };
    const fp = computeFingerprint(targetItem);
    const primary = normalizeHandle(targetItem.handle);

    const toastActions = [];
    if (primary) {
      toastActions.push({
        label: `拉黑 @${primary}`,
        danger: true,
        onClick: () => {
          blockAccountFromItem(primary, targetItem);
        },
      });
    }
    toastActions.push({
      label: '撤销',
      undo: true,
      onClick: () => {
        const live = findLiveArticleByTweetId(idStr, articleEl);
        if (live?.articleEl) cancelEatingAnimation(live.articleEl);
        triggerUnblockTweet(live?.articleEl || articleEl, live?.item || targetItem);
      },
    });
    showToast('已吞掉这条', toastActions, { mascot: true });

    const prevResult = processedArticles.get(articleEl)?.result || null;
    const reportPromise = sendMessage({
      type: 'REPORT_SLOP',
      payload: {
        handle: targetItem.handle,
        displayName: targetItem.displayName || '',
        tweetId: targetItem.tweetId,
        scope: 'tweet',
        text: targetItem.text,
        quotedHandle: targetItem.quotedHandle || '',
        quotedText: targetItem.quotedText || '',
        parentHandle: targetItem.parentHandle || '',
        parentText: targetItem.parentText || '',
        isReply: Boolean(targetItem.isReply),
        isVerified: Boolean(targetItem.isVerified),
        origVerdict: prevResult?.verdict || '',
        origSlopProb: prevResult?.slopProb ?? null,
        origSource: prevResult?.source || '',
      },
    });

    const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    const willHide = shouldCompletelyHide(targetItem, decision);
    if (willHide || normalizeDisplayMode(currentSettings.displayMode) === 'mask') {
      blurFocusInside(articleEl);
    }
    if (reducedMotion || !willHide || !ASSET_URLS.eatSprite || !articleEl.isConnected) {
      if (willHide && articleEl.isConnected) {
        withScrollAnchorPreserved(new Set([articleEl]), () => {
          applyDecision(articleEl, targetItem, decision, fp, { animate: false });
          updateHiddenStreakIndicators({ skipStabilize: true });
        });
      } else {
        applyDecision(articleEl, targetItem, decision, fp, { animate: false });
        updateHiddenStreakIndicators();
      }
      await reportPromise;
      return;
    }

    const ctrl = { cancelled: false, timers: [], userTookOver: false, cleanupScrollWatch: null };
    const startScrollY = window.scrollY || 0;
    const scrollWatcher = attachUserScrollWatcher(() => {
      ctrl.userTookOver = true;
      cancelActiveStabilization();
    }, startScrollY);
    ctrl.cleanupScrollWatch = scrollWatcher;
    eatingControllers.set(articleEl, ctrl);

    processedArticles.set(articleEl, {
      fingerprint: fp,
      item: targetItem,
      result: decision,
      renderedKey: 'eating',
    });
    articleEl.setAttribute('data-antislop-state', 'eating');
    setArticleChildrenInert(articleEl);

    const eatStage = el(
      'div',
      {
        className: 'antislop-eat-stage',
        attrs: { 'data-antislop-ui': '1', 'aria-hidden': 'true' },
        onClick: (e) => {
          e.preventDefault();
          e.stopPropagation();
        },
      },
      [
        el('div', {
          className: 'antislop-eat-sprite',
          style: { backgroundImage: `url("${ASSET_URLS.eatSprite}")` },
        }),
      ]
    );
    articleEl.appendChild(eatStage);

    const isStillTargetNode = () => {
      if (!articleEl.isConnected) return false;
      const curItem = extractTweetData(articleEl) || processedArticles.get(articleEl)?.item;
      return isSameTweetNode(curItem, targetItem);
    };

    let anchorInfo = null;
    const tCollapse = setTimeout(() => {
      if (ctrl.cancelled || !isStillTargetNode()) {
        cancelEatingAnimation(articleEl);
        if (articleEl.isConnected && !ctrl.cancelled) processArticle(articleEl, { forceReprocess: true });
        return;
      }
      scrollWatcher.checkUnexpectedScroll();
      const curRect = articleEl.getBoundingClientRect();
      if (!ctrl.userTookOver && (window.scrollY || 0) > 0 && curRect.top < 0) {
        anchorInfo = pickViewportAnchor(new Set([articleEl]));
      }
      // Pure opacity fade-out: keep natural height untouched until final atomic hide so X's virtual list ResizeObserver never thrashes.
      articleEl.classList.add('antislop-eating-collapsing');
    }, EAT_FADE_DELAY_MS);

    const tFinish = setTimeout(() => {
      ctrl.cleanupScrollWatch?.();
      eatingControllers.delete(articleEl);
      if (ctrl.cancelled) return;
      if (!isStillTargetNode()) {
        restoreArticle(articleEl);
        if (articleEl.isConnected) processArticle(articleEl, { forceReprocess: true });
        return;
      }
      scrollWatcher.checkUnexpectedScroll();
      const userTookOver = ctrl.userTookOver;
      const curRect = articleEl.getBoundingClientRect();
      const finishAnchor = userTookOver
        ? null
        : anchorInfo || ((window.scrollY || 0) > 0 && curRect.top < 0 ? pickViewportAnchor(new Set([articleEl])) : null);
      articleEl.classList.remove('antislop-eating-collapsing');
      eatStage.remove();
      applyDecision(articleEl, targetItem, decision, fp, { animate: false });
      updateHiddenStreakIndicators({ skipStabilize: true });
      if (!userTookOver && finishAnchor?.anchorEl && finishAnchor.anchorEl.isConnected) {
        const curDocY = finishAnchor.anchorEl.getBoundingClientRect().top + (window.scrollY || 0);
        const shift = curDocY - finishAnchor.anchorDocY;
        if (Math.abs(shift) > 1 && Math.abs(shift) <= 4000) {
          compensateScrollBy(shift);
          finishAnchor.anchorDocY = finishAnchor.anchorEl.getBoundingClientRect().top + (window.scrollY || 0);
        }
        stabilizeAnchorAcrossFrames(finishAnchor.anchorEl, finishAnchor.anchorBeforeTop, {
          anchorItem: finishAnchor.anchorItem,
          anchorCell: finishAnchor.anchorCell,
          initialDocY: finishAnchor.anchorDocY,
          respectUserTakeover: true,
        });
      }
    }, EAT_FINISH_DELAY_MS);

    ctrl.timers.push(tCollapse, tFinish);
    await reportPromise;
  }

  async function blockAccountFromItem(targetHandle, curItem) {
    if (!currentSettings.enabled) return;
    const normTarget = normalizeHandle(targetHandle);
    if (!normTarget) return;

    rawLocalBlacklist.add(normTarget);
    localLists.whitelistSet.delete(normTarget);
    rebuildEffectiveBlacklist();
    clearLocalVerdict({ handle: normTarget });

    const matchedTweetIds = [];
    const seenIds = new Set();
    const track = (tItem) => {
      if (!tItem?.tweetId) return;
      const idStr = String(tItem.tweetId);
      userExpandedTweetIds.delete(idStr);
      userMaskedTweetIds.delete(idStr);
      localLists.allowedTweetsSet.delete(idStr);
      if (!seenIds.has(idStr)) {
        seenIds.add(idStr);
        matchedTweetIds.push(idStr);
      }
    };

    let prevResult = null;
    const slopEntries = [];
    const slopArticleSet = new Set();
    const eatingNodes = [];
    if (curItem && itemMatchesHandle(curItem, normTarget)) track(curItem);
    document.querySelectorAll(ARTICLE_SELECTOR).forEach((node) => {
      const meta = processedArticles.get(node);
      if (
        !prevResult &&
        curItem &&
        (meta?.item === curItem || (curItem.tweetId && meta?.item?.tweetId === curItem.tweetId))
      ) {
        prevResult = meta.result || null;
      }
      const elItem = meta?.item || extractTweetData(node);
      if (elItem && itemMatchesHandle(elItem, normTarget)) {
        track(elItem);
        blurFocusInside(node);
        if (eatingControllers.has(node)) eatingNodes.push(node);
        slopArticleSet.add(node);
        slopEntries.push({
          articleEl: node,
          item: elItem,
          fingerprint: meta?.fingerprint || computeFingerprint(elItem),
          match: { verdict: 'SLOP', scope: 'ACCOUNT', matchedHandle: normTarget, source: 'user_block' },
        });
      }
    });

    if (slopEntries.length > 0) {
      applyAsyncSlopDecisionsWithStabilization(slopEntries, slopArticleSet, {
        beforeHide: () => {
          for (const node of eatingNodes) cancelEatingAnimation(node);
        },
      });
    }
    updateHiddenStreakIndicators({ skipStabilize: slopEntries.length > 0 });
    showToast(
      `已拉黑 @${normTarget}`,
      [{ label: '撤销',
        undo: true, onClick: () => triggerUnblockAccount(normTarget, curItem?.tweetId || null) }],
      { mascot: true }
    );

    const isPrimary = normalizeHandle(curItem?.handle) === normTarget;
    await sendMessage({
      type: 'REPORT_SLOP',
      payload: {
        handle: normTarget,
        displayName: isPrimary && curItem ? curItem.displayName : '',
        tweetId: curItem ? curItem.tweetId : null,
        matchedTweetIds: currentSettings.enabled ? matchedTweetIds : [],
        scope: 'account',
        text: isPrimary && curItem ? curItem.text : '',
        quotedHandle: curItem ? curItem.quotedHandle : '',
        quotedText: curItem ? curItem.quotedText : '',
        parentHandle: isPrimary && curItem ? curItem.parentHandle || '' : '',
        parentText: isPrimary && curItem ? curItem.parentText || '' : '',
        isReply: Boolean(isPrimary && curItem && curItem.isReply),
        isVerified: Boolean(isPrimary && curItem && curItem.isVerified),
        origVerdict: isPrimary && prevResult ? prevResult.verdict || '' : '',
        origSlopProb: isPrimary && prevResult ? prevResult.slopProb ?? null : null,
        origSource: isPrimary && prevResult ? prevResult.source || '' : '',
      },
    });
  }

  function createRecoveryButtons(articleEl, item, result, targetHandle) {
    const isSingleBlock = result.source === 'user_block' && result.scope === 'TWEET';
    if (isSingleBlock) {
      return [
        el('button', {
          type: 'button',
          className: 'antislop-btn',
          text: '恢复',
          onClick: (e) => {
            e.preventDefault();
            e.stopPropagation();
            triggerUnblockTweet(articleEl, item);
          },
        }),
      ];
    }

    const notSlopBtn = el('button', {
      type: 'button',
      className: 'antislop-btn',
      text: '不是 Slop',
      title: '放行这条或信任该账号',
      onClick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        const opts = [];
        if (item?.tweetId) {
          opts.push({
            label: '放行此条',
            sub: '只放行这一条推文',
            onClick: () => triggerAllowSingleTweet(articleEl, item),
          });
        }
        if (targetHandle) {
          const indirect = normalizeHandle(item?.handle) !== targetHandle;
          opts.push({
            label: indirect ? `信任关联账号 @${targetHandle}` : `信任账号 @${targetHandle}`,
            sub: '加入白名单，不再拦截该账号',
            onClick: () => triggerWhitelistRecovery(targetHandle, item?.tweetId || null, attachDecisionSnapshot(item, result)),
          });
        }
        if (opts.length === 1) opts[0].onClick();
        else if (opts.length > 1) openFloatingMenu(notSlopBtn, opts, `fp_${item?.tweetId || targetHandle}`);
      },
    });

    return [notSlopBtn];
  }

  function findOuterActionGroup(articleEl) {
    const groups = Array.from(articleEl.querySelectorAll('[role="group"]'));
    if (groups.length === 0) return null;
    const tweetBar = groups.find((g) =>
      g.querySelector('[data-testid="reply"], [data-testid="retweet"], [data-testid="like"], [data-testid="bookmark"]')
    );
    return tweetBar || groups[groups.length - 1];
  }

  function renderExpandedArticle(articleEl, item, result, fingerprint, renderedKey = '', { focusControl = false } = {}) {
    restoreArticle(articleEl);
    articleEl.setAttribute('data-antislop-state', 'expanded');
    if (pageFilteredTweetIds.delete(item?.tweetId)) syncBadgeCount();
    if (renderedKey) {
      processedArticles.set(articleEl, {
        fingerprint: fingerprint || computeFingerprint(item),
        item,
        result,
        renderedKey,
      });
    }

    articleEl.querySelectorAll('.antislop-report-wrap').forEach((n) => n.remove());
    const actionGroup = findOuterActionGroup(articleEl);
    if (!actionGroup) return;

    const targetHandle = normalizeHandle(result.matchedHandle || item.handle);
    const reMaskBtn = el('button', {
      type: 'button',
      className: 'antislop-btn',
      text: '遮罩',
      onClick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        const wasFocused = document.activeElement === reMaskBtn;
        if (item?.tweetId) {
          userExpandedTweetIds.delete(item.tweetId);
          userMaskedTweetIds.add(item.tweetId);
        }
        applyDecision(articleEl, item, result, fingerprint, { animate: false });
        if (wasFocused) {
          articleEl.querySelector(':scope > .antislop-mask-overlay')?.focus?.({ preventScroll: true });
        }
      },
    });
    const wrap = el(
      'div',
      {
        className: 'antislop-report-wrap antislop-in-actionbar',
        attrs: { 'data-antislop-ui': '1', 'data-antislop-expanded-controls': '1' },
      },
      [reMaskBtn, ...createRecoveryButtons(articleEl, item, result, targetHandle)]
    );
    actionGroup.appendChild(wrap);
    if (focusControl) reMaskBtn.focus({ preventScroll: true });
  }

  function renderMaskedArticle(articleEl, item, result, fingerprint, { animate = false } = {}) {
    restoreArticle(articleEl);
    articleEl.setAttribute('data-antislop-state', 'masked');
    setArticleChildrenInert(articleEl);

    const expandArticle = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const wasFocused = Boolean(
        document.activeElement &&
        (document.activeElement === overlay || overlay.contains(document.activeElement))
      );
      if (item?.tweetId) userExpandedTweetIds.add(item.tweetId);
      const expandedKey = computeRenderedKey(item, result);
      renderExpandedArticle(articleEl, item, result, fingerprint, expandedKey, { focusControl: wasFocused });
    };

    const overlay = el(
      'div',
      {
        className: animate ? 'antislop-mask-overlay is-entering' : 'antislop-mask-overlay',
        attrs: {
          'data-antislop-ui': '1',
          role: 'button',
          tabindex: '0',
          'aria-label': '已遮罩，点击查看原帖',
        },
        onClick: expandArticle,
        onKeydown: (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            expandArticle(e);
          }
        },
      },
      [
        el('span', { className: 'antislop-mask-hint', text: '已遮罩 · 点击查看' }),
      ]
    );
    articleEl.appendChild(overlay);
  }

  function computeRenderedKey(item, result) {
    if (!currentSettings.enabled || isDecisionAllowed(result)) {
      return 'allow';
    }
    const targetHandle = normalizeHandle(result.matchedHandle || item?.handle);
    const isSingleBlock = result.source === 'user_block' && result.scope === 'TWEET' ? '1' : '0';
    if (item?.tweetId && userExpandedTweetIds.has(item.tweetId)) {
      return `expanded|${targetHandle}|${isSingleBlock}|${item.tweetId || ''}`;
    }
    if (shouldCompletelyHide(item, result)) {
      return 'hidden';
    }
    return `masked|${targetHandle}|${isSingleBlock}|${item?.tweetId || ''}`;
  }

  function isRenderedDomIntact(articleEl, renderedKey, item) {
    const state = articleEl.getAttribute?.('data-antislop-state') || '';
    if (renderedKey === 'allow') {
      if (state) return false;
      const selfHandle = detectSelfHandle();
      const itemHandle = normalizeHandle(item?.handle);
      const shouldHaveBtn = !(selfHandle && itemHandle && selfHandle === itemHandle);
      if (!shouldHaveBtn) {
        return !articleEl.querySelector('.antislop-report-wrap');
      }
      const existingWrap = articleEl.querySelector('.antislop-report-wrap');
      if (existingWrap) {
        if (existingWrap.hasAttribute('data-antislop-expanded-controls')) return false;
        if (!existingWrap.classList?.contains('antislop-in-actionbar') && findOuterActionGroup(articleEl)) {
          return false;
        }
        return true;
      }
      return !findOuterActionGroup(articleEl);
    }
    if (renderedKey === 'hidden') {
      return state === 'hidden' || state === 'collapsing';
    }
    if (renderedKey.startsWith('masked|')) {
      const hasOverlay = state === 'masked' && Boolean(articleEl.querySelector(':scope > .antislop-mask-overlay'));
      if (hasOverlay) setArticleChildrenInert(articleEl);
      return hasOverlay;
    }
    if (renderedKey.startsWith('expanded|')) {
      return (
        state === 'expanded' &&
        Boolean(articleEl.querySelector('.antislop-report-wrap[data-antislop-expanded-controls="1"]'))
      );
    }
    return false;
  }

  function applyDecision(articleEl, item, result, fingerprint, { animate = false } = {}) {
    const fp = fingerprint || computeFingerprint(item);
    const nextRenderedKey = computeRenderedKey(item, result);
    const existing = processedArticles.get(articleEl);

    if (!currentSettings.enabled || isDecisionAllowed(result)) {
      if (item?.tweetId) {
        pageFilteredTweetIds.delete(item.tweetId);
        syncBadgeCount();
      }
      if (existing?.renderedKey === nextRenderedKey && isRenderedDomIntact(articleEl, nextRenderedKey, item)) {
        processedArticles.set(articleEl, { fingerprint: fp, item, result, renderedKey: nextRenderedKey });
        return;
      }
      restoreArticle(articleEl);
      ensureReportButton(articleEl, item);
      processedArticles.set(articleEl, { fingerprint: fp, item, result, renderedKey: nextRenderedKey });
      return;
    }

    if (!articleEl.isConnected) return;
    if (existing?.renderedKey === nextRenderedKey && isRenderedDomIntact(articleEl, nextRenderedKey, item)) {
      confirmPageInterception(articleEl, item);
      processedArticles.set(articleEl, { fingerprint: fp, item, result, renderedKey: nextRenderedKey });
      return;
    }

    processedArticles.set(articleEl, { fingerprint: fp, item, result, renderedKey: nextRenderedKey });

    if (nextRenderedKey.startsWith('expanded|')) {
      renderExpandedArticle(articleEl, item, result, fp, nextRenderedKey);
      return;
    }

    if (nextRenderedKey === 'hidden') {
      restoreArticle(articleEl);
      articleEl.setAttribute('data-antislop-state', 'hidden');
    } else {
      renderMaskedArticle(articleEl, item, result, fp, { animate });
    }
    confirmPageInterception(articleEl, item);
  }

  function confirmPageInterception(articleEl, item) {
    if (!item?.tweetId || !articleEl.isConnected) return;
    const state = articleEl.getAttribute('data-antislop-state');
    if (state === 'hidden' || (state === 'masked' && articleEl.querySelector(':scope > .antislop-mask-overlay'))) {
      pageFilteredTweetIds.add(item.tweetId);
      syncBadgeCount();
    }
  }

  function collapseArticleSmoothly(articleEl, item, result, fingerprint) {
    if (!articleEl?.isConnected) return;
    const fp = fingerprint || computeFingerprint(item);
    const targetItem = item;
    restoreArticle(articleEl);
    processedArticles.set(articleEl, {
      fingerprint: fp,
      item: targetItem,
      result,
      renderedKey: 'hidden',
    });
    // Fade opacity only while keeping layout height fixed, then hide atomically in one layout change.
    articleEl.setAttribute('data-antislop-state', 'collapsing');

    const ctrl = { cancelled: false, rafId: null, timerId: null };
    autoCollapsingControllers.set(articleEl, ctrl);

    const scheduleFrame =
      typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (cb) => setTimeout(cb, 0);

    ctrl.rafId = scheduleFrame(() => {
      ctrl.rafId = null;
      if (ctrl.cancelled || !articleEl.isConnected) return;
      articleEl.classList.add('antislop-auto-collapsing');
    });

    ctrl.timerId = setTimeout(() => {
      autoCollapsingControllers.delete(articleEl);
      if (ctrl.cancelled || !articleEl.isConnected) return;
      const curItem = extractTweetData(articleEl) || processedArticles.get(articleEl)?.item;
      if (!isSameTweetNode(curItem, targetItem)) {
        restoreArticle(articleEl);
        processArticle(articleEl, { forceReprocess: true });
        return;
      }
      const finishHide = () => {
        articleEl.classList.remove('antislop-auto-collapsing');
        articleEl.setAttribute('data-antislop-state', 'hidden');
        confirmPageInterception(articleEl, targetItem);
        updateHiddenStreakIndicators({ skipStabilize: true });
      };
      if ((window.scrollY || 0) > 0 && articleEl.getBoundingClientRect().top < 0) {
        withScrollAnchorPreserved(new Set([articleEl]), finishHide);
      } else {
        finishHide();
      }
    }, AUTO_COLLAPSE_MS);
  }

  function updateHiddenStreakIndicators({ skipStabilize = false } = {}) {
    if (!currentSettings.enabled || !getFocalTweetId()) {
      const hadBars = Boolean(document.querySelector('.antislop-streak-bar'));
      if (hadBars) {
        withScrollAnchorPreserved(null, () => {
          document.querySelectorAll('.antislop-streak-bar').forEach((n) => n.remove());
        });
      }
      return;
    }

    const colRoot = document.querySelector('[data-testid="primaryColumn"]') || document;
    const pageCtx = resolvePageContext();
    const desired = new Map();
    let streak = [];
    const flushStreak = () => {
      if (streak.length < 5) {
        streak = [];
        return;
      }
      const run = streak.slice();
      streak = [];
      const lastCell = run[run.length - 1].cell;
      const runIds = run.map((entry) => processedArticles.get(entry.article)?.item?.tweetId || '').join(',');
      desired.set(lastCell, { key: `${run.length}:${runIds}`, run });
    };

    for (const cell of colRoot.querySelectorAll('[data-testid="cellInnerDiv"], li[data-index]')) {
      const hidden = cell.querySelector('article[data-antislop-state="hidden"]');
      const visible = cell.querySelector('article:not([data-antislop-state="hidden"])');
      if (hidden && !visible) {
        const replyCtx = getArticleReplyContext(hidden, pageCtx);
        if (replyCtx.afterFocal && !replyCtx.inDiscoverMore) {
          streak.push({ cell, article: hidden });
          continue;
        }
      }
      flushStreak();
    }
    flushStreak();

    const applyBarDiff = () => {
      document.querySelectorAll('.antislop-streak-bar').forEach((bar) => {
        const cell = bar.parentElement;
        if (!cell || !desired.has(cell)) {
          bar.remove();
        }
      });

      for (const [lastCell, { key, run }] of desired.entries()) {
        const existingBar = Array.from(lastCell.children || []).find((ch) =>
          ch.classList?.contains?.('antislop-streak-bar')
        );
        if (existingBar && existingBar.getAttribute('data-antislop-streak-key') === key) {
          continue;
        }
        if (existingBar) existingBar.remove();

        const bar = el(
          'div',
          {
            className: 'antislop-streak-bar',
            attrs: { 'data-antislop-ui': '1', 'data-antislop-streak-key': key },
          },
          [
            el('span', { className: 'antislop-streak-text', text: `已静默收起 ${run.length} 条回复` }),
            el('button', {
              type: 'button',
              className: 'antislop-btn',
              text: '临时查看',
              onClick: (e) => {
                e.preventDefault();
                e.stopPropagation();
                const expandedNodes = new Set(run.map((entry) => entry.article));
                withScrollAnchorPreserved(expandedNodes, () => {
                  for (const entry of run) {
                    const meta = processedArticles.get(entry.article);
                    if (meta?.item?.tweetId && entry.article.isConnected && entry.article.getAttribute('data-antislop-state') === 'hidden') {
                      userExpandedTweetIds.add(meta.item.tweetId);
                      applyDecision(entry.article, meta.item, meta.result, meta.fingerprint, { animate: false });
                    }
                  }
                  updateHiddenStreakIndicators({ skipStabilize: true });
                });
              },
            }),
          ]
        );
        lastCell.insertBefore(bar, lastCell.firstChild);
      }
    };

    let willMutate = false;
    for (const bar of document.querySelectorAll('.antislop-streak-bar')) {
      const cell = bar.parentElement;
      if (!cell || !desired.has(cell)) {
        willMutate = true;
        break;
      }
    }
    if (!willMutate) {
      for (const [lastCell, { key }] of desired.entries()) {
        const existingBar = Array.from(lastCell.children || []).find((ch) =>
          ch.classList?.contains?.('antislop-streak-bar')
        );
        if (!existingBar || existingBar.getAttribute('data-antislop-streak-key') !== key) {
          willMutate = true;
          break;
        }
      }
    }

    if (!willMutate) return;
    if (skipStabilize) {
      applyBarDiff();
    } else {
      withScrollAnchorPreserved(new Set(desired.keys()), applyBarDiff);
    }
  }

  function openReportContextMenu(anchorBtn, articleEl, getLatestItem) {
    const cur = getLatestItem() || {};
    const snapshotItem = cur;
    const resolveTargetArticle = () => findLiveArticleByTweetId(snapshotItem.tweetId, articleEl);
    const primary = normalizeHandle(cur.handle);
    const retweeter = normalizeHandle(cur.retweeterHandle);
    const quoted = normalizeHandle(cur.quotedHandle);
    const opts = [
      {
        label: '屏蔽这条',
        sub: '只收起这一条，不拉黑作者',
        onClick: () => {
          const live = resolveTargetArticle();
          if (live?.articleEl) eatSingleTweetWithAnimation(live.articleEl, live.item || snapshotItem);
        },
      },
    ];

    if (primary) {
      opts.push({
        label: `拉黑 @${primary}`,
        danger: true,
        sub: '隐藏该账号的全部推文与回复',
        onClick: () => {
          const live = resolveTargetArticle();
          blockAccountFromItem(primary, live?.item || snapshotItem);
        },
      });
    }
    if (retweeter && retweeter !== primary) {
      opts.push({
        danger: true,
        label: `拉黑转帖 @${retweeter}`,
        onClick: () => {
          const live = resolveTargetArticle();
          blockAccountFromItem(retweeter, live?.item || snapshotItem);
        },
      });
    }
    if (quoted && quoted !== primary && quoted !== retweeter) {
      opts.push({
        danger: true,
        label: `拉黑引用 @${quoted}`,
        onClick: () => {
          const live = resolveTargetArticle();
          blockAccountFromItem(quoted, live?.item || snapshotItem);
        },
      });
    }
    openFloatingMenu(anchorBtn, opts, `report_${cur.tweetId || primary}`);
  }

  function ensureReportButton(articleEl, item) {
    const selfHandle = detectSelfHandle();
    const itemHandle = normalizeHandle(item?.handle);
    if (selfHandle && itemHandle && selfHandle === itemHandle) {
      articleEl.querySelectorAll('.antislop-report-wrap').forEach((n) => n.remove());
      return;
    }

    const actionGroup = findOuterActionGroup(articleEl);
    if (!actionGroup) return;

    const existing = articleEl.querySelector('.antislop-report-wrap');
    if (existing) {
      if (existing.hasAttribute('data-antislop-expanded-controls') || existing.parentElement !== actionGroup) {
        existing.remove();
      } else {
        return;
      }
    }

    const getLatestItem = () => processedArticles.get(articleEl)?.item || extractTweetData(articleEl) || item;

    const triggerChildren = [];
    if (ASSET_URLS.triggerIdle) {
      triggerChildren.push(
        el('img', {
          className: 'antislop-baku-img is-idle',
          src: ASSET_URLS.triggerIdle,
          width: 19,
          height: 19,
          alt: '',
          attrs: { draggable: 'false', 'aria-hidden': 'true' },
        })
      );
    }
    if (ASSET_URLS.triggerAlert) {
      triggerChildren.push(
        el('img', {
          className: 'antislop-baku-img is-alert',
          src: ASSET_URLS.triggerAlert,
          width: 19,
          height: 19,
          alt: '',
          attrs: { draggable: 'false', 'aria-hidden': 'true' },
        })
      );
    }
    if (triggerChildren.length === 0) {
      triggerChildren.push(el('span', { text: 'Slop' }));
    }

    const btn = el(
      'button',
      {
        type: 'button',
        className: 'antislop-report-trigger',
        title: '喂给静貘：单击吞掉这条，右键更多选项',
        attrs: {
          'aria-label': '喂给静貘：单击吞掉这条，右键更多选项',
        },
        onClick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.shiftKey) {
            openReportContextMenu(btn, articleEl, getLatestItem);
            return;
          }
          eatSingleTweetWithAnimation(articleEl, getLatestItem());
        },
        onContextmenu: (e) => {
          e.preventDefault();
          e.stopPropagation();
          openReportContextMenu(btn, articleEl, getLatestItem);
        },
      },
      triggerChildren
    );

    actionGroup.appendChild(
      el(
        'div',
        {
          className: 'antislop-report-wrap antislop-in-actionbar',
          attrs: { 'data-antislop-ui': '1' },
        },
        btn
      )
    );
  }

  function collectCascadeSessionAccountTargets(accountHandle, selfHandle, alreadyCollected) {
    const norm = normalizeHandle(accountHandle);
    const out = [];
    if (!norm || (selfHandle && norm === selfHandle)) return out;

    document.querySelectorAll(ARTICLE_SELECTOR).forEach((node) => {
      if (alreadyCollected.has(node)) return;
      if (eatingControllers.has(node) || autoCollapsingControllers.has(node)) return;
      const meta = processedArticles.get(node);
      if (!meta?.item || !isDecisionAllowed(meta.result)) return;
      if (meta.result?.source === 'whitelist' || meta.result?.source === 'allowed_tweet' || meta.result?.source === 'self') {
        return;
      }
      if (itemMatchesHandle(meta.item, norm)) {
        out.push({
          articleEl: node,
          item: meta.item,
          fingerprint: meta.fingerprint,
          match: {
            verdict: 'SLOP',
            scope: 'ACCOUNT',
            matchedHandle: norm,
            source: 'session_account',
            reason: `Session slop account @${norm}`,
          },
        });
      }
    });
    return out;
  }

  function cancelActiveStabilization() {
    if (activeStabilization) {
      activeStabilization.cancel();
      activeStabilization = null;
    }
  }

  function compensateScrollBy(deltaY) {
    if (!Number.isFinite(deltaY) || Math.abs(deltaY) <= 1) return;
    window.scrollBy(0, deltaY);
    lastWrittenScrollY = window.scrollY || 0;
  }

  function attachUserScrollWatcher(onTakeover, initialScrollY = window.scrollY || 0) {
    let triggered = false;
    let baselineScrollY = initialScrollY;
    lastWrittenScrollY = initialScrollY;

    const trigger = () => {
      if (triggered) return;
      triggered = true;
      cleanup();
      onTakeover?.();
    };

    const onInput = (e) => {
      if (
        e &&
        e.type === 'keydown' &&
        !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)
      ) {
        return;
      }
      trigger();
    };

    const checkUnexpectedScroll = () => {
      if (triggered) return true;
      const curY = window.scrollY || 0;
      const expected = lastWrittenScrollY != null ? lastWrittenScrollY : baselineScrollY;
      if (Math.abs(curY - expected) > 4) {
        trigger();
        return true;
      }
      return false;
    };

    const cleanup = () => {
      window.removeEventListener('wheel', onInput);
      window.removeEventListener('touchmove', onInput);
      window.removeEventListener('keydown', onInput);
      window.removeEventListener('scroll', checkUnexpectedScroll);
    };

    window.addEventListener('wheel', onInput, { passive: true });
    window.addEventListener('touchmove', onInput, { passive: true });
    window.addEventListener('keydown', onInput, { passive: true });
    window.addEventListener('scroll', checkUnexpectedScroll, { passive: true });

    const api = () => cleanup();
    api.checkUnexpectedScroll = checkUnexpectedScroll;
    return api;
  }

  function pickViewportAnchor(excludeSet = null) {
    const vh = window.innerHeight || document.documentElement?.clientHeight || 0;
    const colRoot = document.querySelector('[data-testid="primaryColumn"]') || document;
    let anchorEl = null;
    let anchorBeforeTop = 0;
    let anchorItem = null;
    let fallbackEl = null;
    let fallbackTop = 0;
    let fallbackItem = null;
    for (const node of colRoot.querySelectorAll(ARTICLE_SELECTOR)) {
      if (excludeSet?.has?.(node)) continue;
      const st = node.getAttribute('data-antislop-state');
      if (st === 'hidden' || st === 'collapsing' || st === 'eating') continue;
      const r = node.getBoundingClientRect();
      if (r.height <= 0) continue;
      const nodeItem = processedArticles.get(node)?.item || extractTweetData(node);
      if (r.top >= 0 && (vh <= 0 || r.top < vh)) {
        anchorEl = node;
        anchorBeforeTop = r.top;
        anchorItem = nodeItem;
        break;
      }
      if (!fallbackEl && r.bottom > 40 && (vh <= 0 || r.top < vh)) {
        fallbackEl = node;
        fallbackTop = r.top;
        fallbackItem = nodeItem;
      }
    }
    if (!anchorEl && fallbackEl) {
      anchorEl = fallbackEl;
      anchorBeforeTop = fallbackTop;
      anchorItem = fallbackItem;
    }
    if (!anchorEl) return null;
    const anchorCell = anchorEl.closest?.('[data-testid="cellInnerDiv"], li[data-index]') || null;
    return {
      anchorEl,
      anchorCell,
      anchorBeforeTop,
      anchorDocY: anchorBeforeTop + (window.scrollY || 0),
      anchorItem,
    };
  }

  function stabilizeAnchorAcrossFrames(
    anchorEl,
    initialTop,
    {
      anchorItem = null,
      anchorCell = null,
      initialDocY = null,
      settleFrames = 3,
      timeoutMs = 450,
      respectUserTakeover = false,
    } = {}
  ) {
    cancelActiveStabilization();
    let cancelled = false;
    let anchorDocY = Number.isFinite(initialDocY) ? initialDocY : initialTop + (window.scrollY || 0);
    let didCompensate = false;
    let remainingSettleFrames = settleFrames;
    let rafId = null;
    let cleanupTimer = null;
    let styleObserver = null;

    const cleanupScrollWatch = respectUserTakeover
      ? attachUserScrollWatcher(() => {
          cancelled = true;
          cleanup();
        }, window.scrollY || 0)
      : null;

    const cleanup = () => {
      cancelled = true;
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      rafId = null;
      if (cleanupTimer) clearTimeout(cleanupTimer);
      cleanupTimer = null;
      if (styleObserver) {
        styleObserver.disconnect();
        styleObserver = null;
      }
      cleanupScrollWatch?.();
      if (activeStabilization?.cancel === cleanup) {
        activeStabilization = null;
      }
    };

    const syncAnchor = () => {
      if (cancelled || !anchorEl.isConnected) {
        cleanup();
        return false;
      }
      if (cleanupScrollWatch?.checkUnexpectedScroll?.()) {
        cleanup();
        return false;
      }
      if (anchorItem) {
        const curItem = processedArticles.get(anchorEl)?.item || extractTweetData(anchorEl);
        if (!isSameTweetNode(curItem, anchorItem)) {
          cleanup();
          return false;
        }
      }
      // Track document-space Y (rect.top + scrollY) so user scrolling produces 0 shift while X virtual-list translateY collapse is compensated 1:1.
      const curDocY = anchorEl.getBoundingClientRect().top + (window.scrollY || 0);
      const shift = curDocY - anchorDocY;
      if (Math.abs(shift) > 4000) {
        cleanup();
        return false;
      }
      if (Math.abs(shift) > 1) {
        compensateScrollBy(shift);
        anchorDocY = anchorEl.getBoundingClientRect().top + (window.scrollY || 0);
        didCompensate = true;
        remainingSettleFrames = settleFrames;
      }
      return true;
    };

    activeStabilization = { cancel: cleanup };
    cleanupTimer = setTimeout(cleanup, timeoutMs);

    const cellToWatch = anchorCell || anchorEl.closest?.('[data-testid="cellInnerDiv"], li[data-index]') || null;
    if (cellToWatch && typeof MutationObserver === 'function') {
      // Intercept X virtual-list translateY updates in the same microtask before browser paint (0-frame flash).
      styleObserver = new MutationObserver((mutations) => {
        if (cancelled) return;
        for (const m of mutations) {
          if (m.type === 'attributes') {
            syncAnchor();
            return;
          }
        }
      });
      styleObserver.observe(cellToWatch, { attributes: true, attributeFilter: ['style'] });
    }

    const step = () => {
      rafId = null;
      if (!syncAnchor()) return;
      if (didCompensate) {
        remainingSettleFrames -= 1;
        if (remainingSettleFrames <= 0) {
          cleanup();
          return;
        }
      }
      if (!cancelled && typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(step);
      }
    };

    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(step);
    }
  }

  function countCollapsedLayoutNodes() {
    return (
      document.querySelectorAll('article[data-antislop-state="hidden"], article[data-antislop-state="collapsing"], .antislop-streak-bar')
        .length
    );
  }

  function hasTargetAboveAnchor(excludeSet, anchorBeforeTop) {
    if (!excludeSet) return true;
    for (const node of excludeSet) {
      if (!node || typeof node.getBoundingClientRect !== 'function') continue;
      const r = node.getBoundingClientRect();
      if (r.top < anchorBeforeTop) return true;
    }
    return false;
  }

  function withScrollAnchorPreserved(excludeSet, mutateFn, { settleFrames = 3, timeoutMs = 450 } = {}) {
    const scrollY = window.scrollY || 0;
    const anchorInfo = scrollY > 0 ? pickViewportAnchor(excludeSet) : null;
    const beforeCount = anchorInfo ? countCollapsedLayoutNodes() : 0;
    const mayAffectAnchor = anchorInfo ? hasTargetAboveAnchor(excludeSet, anchorInfo.anchorBeforeTop) : false;
    mutateFn();
    if (!anchorInfo?.anchorEl || !anchorInfo.anchorEl.isConnected) return;
    const curDocY = anchorInfo.anchorEl.getBoundingClientRect().top + (window.scrollY || 0);
    const shift = curDocY - anchorInfo.anchorDocY;
    const layoutChanged = countCollapsedLayoutNodes() !== beforeCount;
    if (Math.abs(shift) > 1 && Math.abs(shift) <= 4000) {
      compensateScrollBy(shift);
      anchorInfo.anchorDocY = anchorInfo.anchorEl.getBoundingClientRect().top + (window.scrollY || 0);
    }
    if (Math.abs(shift) > 1 || (layoutChanged && mayAffectAnchor)) {
      stabilizeAnchorAcrossFrames(anchorInfo.anchorEl, anchorInfo.anchorBeforeTop, {
        anchorItem: anchorInfo.anchorItem,
        anchorCell: anchorInfo.anchorCell,
        initialDocY: anchorInfo.anchorDocY,
        settleFrames,
        timeoutMs,
      });
    }
  }

  function applyAsyncSlopDecisionsWithStabilization(slopEntries, slopArticleSet, { beforeHide = null } = {}) {
    const vh = window.innerHeight || document.documentElement?.clientHeight || 0;
    const scrollY = window.scrollY || 0;
    const aboveEntries = [];
    const topStraddlingEntries = [];
    const visibleEntries = [];
    const belowEntries = [];

    for (const entry of slopEntries) {
      const rect = entry.articleEl.getBoundingClientRect();
      if (rect.bottom <= 0) {
        aboveEntries.push({ ...entry, rect });
      } else if (rect.top < 0 && rect.bottom > 0) {
        topStraddlingEntries.push({ ...entry, rect });
      } else if (vh > 0 && rect.top >= vh) {
        belowEntries.push({ ...entry, rect });
      } else {
        visibleEntries.push({ ...entry, rect });
      }
    }

    const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    const hasAboveHide = aboveEntries.some(({ item, match }) => shouldCompletelyHide(item, match));
    const hasTopStraddlingHide = topStraddlingEntries.some(({ item, match }) => shouldCompletelyHide(item, match));
    const needsAnchor = (hasAboveHide || hasTopStraddlingHide) && scrollY > 0;
    const anchorInfo = needsAnchor ? pickViewportAnchor(slopArticleSet) : null;

    if (typeof beforeHide === 'function') beforeHide();

    for (const entry of belowEntries) {
      applyDecision(entry.articleEl, entry.item, entry.match, entry.fingerprint, { animate: false });
    }
    for (const entry of aboveEntries) {
      applyDecision(entry.articleEl, entry.item, entry.match, entry.fingerprint, { animate: false });
    }
    // Top-straddling posts collapse atomically (never multi-frame) so X's ResizeObserver reflows once and anchor stabilization eliminates 100% of jitter.
    for (const entry of topStraddlingEntries) {
      if (shouldCompletelyHide(entry.item, entry.match)) {
        blurFocusInside(entry.articleEl);
        applyDecision(entry.articleEl, entry.item, entry.match, entry.fingerprint, { animate: false });
      } else {
        applyDecision(entry.articleEl, entry.item, entry.match, entry.fingerprint, { animate: !reducedMotion });
      }
    }
    for (const entry of visibleEntries) {
      if (shouldCompletelyHide(entry.item, entry.match) && !reducedMotion && entry.rect.height > 0) {
        blurFocusInside(entry.articleEl);
        collapseArticleSmoothly(entry.articleEl, entry.item, entry.match, entry.fingerprint);
      } else {
        if (shouldCompletelyHide(entry.item, entry.match)) blurFocusInside(entry.articleEl);
        applyDecision(entry.articleEl, entry.item, entry.match, entry.fingerprint, { animate: !reducedMotion });
      }
    }

    if (anchorInfo?.anchorEl && anchorInfo.anchorEl.isConnected) {
      const curDocY = anchorInfo.anchorEl.getBoundingClientRect().top + (window.scrollY || 0);
      const immediateShift = curDocY - anchorInfo.anchorDocY;
      if (Math.abs(immediateShift) > 1 && Math.abs(immediateShift) <= 4000) {
        compensateScrollBy(immediateShift);
        anchorInfo.anchorDocY = anchorInfo.anchorEl.getBoundingClientRect().top + (window.scrollY || 0);
      }
      stabilizeAnchorAcrossFrames(anchorInfo.anchorEl, anchorInfo.anchorBeforeTop, {
        anchorItem: anchorInfo.anchorItem,
        anchorCell: anchorInfo.anchorCell,
        initialDocY: anchorInfo.anchorDocY,
      });
    }
  }

  async function flushQueue() {
    flushTimer = null;
    if (pendingQueue.size === 0 || !currentSettings.enabled) return;

    const batchEntries = Array.from(pendingQueue.values());
    pendingQueue.clear();
    activeAiBatches.add(batchEntries);
    const resp = await sendMessage({ type: 'CLASSIFY_BATCH', items: batchEntries.map((e) => e.item) });
    if (handleRouteChangeIfNeeded()) scheduleScan();
    if (!activeAiBatches.delete(batchEntries) || !currentSettings.enabled) return;

    const results = Array.isArray(resp?.results) ? resp.results : [];
    const newlyCaughtAccounts = new Set();
    const allowEntries = [];
    const slopEntries = [];
    const slopArticleSet = new Set();

    for (const entry of batchEntries) {
      let match = results.find((r) => r && r.tweetId === entry.item.tweetId) || {
        tweetId: entry.item.tweetId,
        verdict: 'ALLOW',
        scope: 'TWEET',
        source: 'allow',
      };

      const local = evaluateLocalRules(entry.item, localLists);
      if (local.source !== 'allow') {
        match = local;
      } else if (localLists.whitelistSet.has(normalizeHandle(match.matchedHandle))) {
        match = { ...match, verdict: 'ALLOW', scope: 'TWEET', source: 'whitelist' };
      }

      if (
        match.source &&
        match.source !== 'ai_fallback_allow' &&
        match.source !== 'rate_limited_allow' &&
        match.source !== 'disabled' &&
        local.source === 'allow' &&
        match.source !== 'whitelist'
      ) {
        writeLocalVerdict(entry.item.tweetId, match);
      }
      const matchedHandle = normalizeHandle(match.matchedHandle);
      if (
        !isDecisionAllowed(match) &&
        match.scope === 'ACCOUNT' &&
        matchedHandle &&
        !localLists.whitelistSet.has(matchedHandle)
      ) {
        addLocalSessionAccount(matchedHandle);
        newlyCaughtAccounts.add(matchedHandle);
      }

      if (!entry.articleEl?.isConnected) continue;
      const currentMeta = processedArticles.get(entry.articleEl);
      if (currentMeta?.item && !isSameTweetNode(currentMeta.item, entry.item)) continue;
      if (eatingControllers.has(entry.articleEl) || autoCollapsingControllers.has(entry.articleEl)) continue;

      if (isDecisionAllowed(match)) {
        allowEntries.push({ ...entry, match });
      } else if (entry.item.tweetId && userExpandedTweetIds.has(entry.item.tweetId)) {
        allowEntries.push({ ...entry, match });
      } else {
        const curState = entry.articleEl.getAttribute?.('data-antislop-state');
        if (curState === 'hidden' || curState === 'masked') {
          applyDecision(entry.articleEl, entry.item, match, entry.fingerprint, { animate: false });
        } else {
          slopEntries.push({ ...entry, match });
          slopArticleSet.add(entry.articleEl);
        }
      }
    }

    if (newlyCaughtAccounts.size > 0) {
      const selfHandle = detectSelfHandle();
      for (const acct of newlyCaughtAccounts) {
        for (const extra of collectCascadeSessionAccountTargets(acct, selfHandle, slopArticleSet)) {
          slopEntries.push(extra);
          slopArticleSet.add(extra.articleEl);
          enqueueLocalInterceptReport(extra.item, extra.match);
        }
      }
    }

    for (const entry of allowEntries) {
      applyDecision(entry.articleEl, entry.item, entry.match, entry.fingerprint, { animate: false });
    }

    if (slopEntries.length > 0) {
      applyAsyncSlopDecisionsWithStabilization(slopEntries, slopArticleSet);
    }

    updateHiddenStreakIndicators({ skipStabilize: slopEntries.length > 0 });
  }

  function resetDetailPageContext() {
    cachedFocalPost = null;
    cachedFocalArticleEl = null;
    cachedDiscoverMoreEl = null;
    cachedDiscoverMorePos = null;
  }

  function handleRouteChangeIfNeeded() {
    const curPath = window.location.pathname;
    if (curPath === lastPathname) return false;
    lastPathname = curPath;
    cancelActiveStabilization();
    resetDetailPageContext();
    hasCompletedScan = false;
    pendingQueue.clear();
    activeAiBatches.clear();
    pageFilteredTweetIds.clear();
    userExpandedTweetIds.clear();
    document.querySelectorAll('article[data-antislop-state="collapsing"], article[data-antislop-state="eating"]')
      .forEach(restoreArticle);
    userMaskedTweetIds.clear();
    closeFloatingMenu();
    syncBadgeCount();
    syncThemeAttr();
    return true;
  }

  function getElementVirtualPosition(node) {
    if (!node) return null;
    const cell = node.closest?.('[data-testid="cellInnerDiv"]') || node;
    const transformText =
      (cell?.style && typeof cell.style.transform === 'string' && cell.style.transform) ||
      cell?.getAttribute?.('style') ||
      '';
    const m = transformText.match(/translateY\(\s*(-?\d+(?:\.\d+)?)px\s*\)/i);
    if (m) {
      const y = Number(m[1]);
      if (Number.isFinite(y)) return { kind: 'translateY', y };
    }
    if (typeof node.getBoundingClientRect === 'function') {
      const rect = node.getBoundingClientRect();
      if (rect && Number.isFinite(rect.top)) {
        return { kind: 'docY', y: rect.top + (window.scrollY || 0) };
      }
    }
    return null;
  }

  function resolvePageContext(articlesForFullScan = null) {
    const focalTweetId = getFocalTweetId();
    if (!focalTweetId) {
      resetDetailPageContext();
      return {
        focalTweetId: null,
        focalArticleEl: null,
        discoverMoreEl: null,
        discoverMorePos: null,
        newlyFoundFocal: false,
        newlyFoundDiscoverMore: false,
      };
    }

    if (cachedFocalPost && cachedFocalPost.tweetId !== focalTweetId) {
      resetDetailPageContext();
    }

    if (cachedFocalArticleEl && !cachedFocalArticleEl.isConnected) {
      cachedFocalArticleEl = null;
    }
    const hadDiscoverMoreBefore = Boolean(cachedDiscoverMoreEl || cachedDiscoverMorePos);
    let newlyFoundDiscoverMore = false;
    if (cachedDiscoverMoreEl && !cachedDiscoverMoreEl.isConnected) {
      cachedDiscoverMoreEl = null;
    }

    let newlyFoundFocal = false;
    if (!cachedFocalArticleEl) {
      const candidates = articlesForFullScan || document.querySelectorAll(ARTICLE_SELECTOR);
      for (const node of candidates) {
        if (node.querySelector?.(`a[href*="/status/${focalTweetId}"]`)) {
          const probe = extractTweetData(node);
          if (probe && String(probe.tweetId) === String(focalTweetId)) {
            cachedFocalArticleEl = node;
            cachedFocalPost = {
              tweetId: focalTweetId,
              handle: probe.handle || '',
              text: (probe.text || '').slice(0, 240),
            };
            newlyFoundFocal = true;
            break;
          }
        }
      }
    }

    if (cachedDiscoverMoreEl) {
      const pos = getElementVirtualPosition(cachedDiscoverMoreEl);
      if (pos) cachedDiscoverMorePos = pos;
    } else {
      const col = document.querySelector('[data-testid="primaryColumn"]') || document;
      const headingCandidates = col.querySelectorAll('h2, [role="heading"], [data-testid="cellInnerDiv"] span');
      for (const node of headingCandidates) {
        if (node.closest?.(ARTICLE_SELECTOR)) continue;
        if (isDiscoverMoreHeadingText(node.textContent || '')) {
          cachedDiscoverMoreEl = node;
          cachedDiscoverMorePos = getElementVirtualPosition(node) || cachedDiscoverMorePos;
          if (!hadDiscoverMoreBefore) newlyFoundDiscoverMore = true;
          break;
        }
      }
    }

    return {
      focalTweetId,
      focalArticleEl: cachedFocalArticleEl,
      discoverMoreEl: cachedDiscoverMoreEl,
      discoverMorePos: cachedDiscoverMorePos,
      newlyFoundFocal,
      newlyFoundDiscoverMore,
    };
  }

  function getArticleReplyContext(articleEl, pageCtx) {
    const { focalTweetId, focalArticleEl, discoverMoreEl, discoverMorePos } = pageCtx;
    if (!focalTweetId) return {};
    let inDiscoverMore = false;
    if (
      discoverMoreEl &&
      discoverMoreEl.isConnected !== false &&
      typeof discoverMoreEl.compareDocumentPosition === 'function'
    ) {
      inDiscoverMore = Boolean(discoverMoreEl.compareDocumentPosition(articleEl) & Node.DOCUMENT_POSITION_FOLLOWING);
    } else if (!focalArticleEl && discoverMorePos) {
      const artPos = getElementVirtualPosition(articleEl);
      if (discoverMorePos.kind === 'translateY' && artPos?.kind === 'translateY') {
        inDiscoverMore = artPos.y > discoverMorePos.y;
      } else if (discoverMorePos.kind === 'docY' && artPos?.kind === 'docY') {
        inDiscoverMore = artPos.y >= discoverMorePos.y - 20;
      }
    }
    if (inDiscoverMore) {
      return { focalTweetId, afterFocal: false, inDiscoverMore: true };
    }
    if (focalArticleEl) {
      if (articleEl === focalArticleEl) {
        return { focalTweetId, afterFocal: false, inDiscoverMore: false };
      }
      const isAfter =
        typeof focalArticleEl.compareDocumentPosition === 'function' &&
        Boolean(focalArticleEl.compareDocumentPosition(articleEl) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { focalTweetId, afterFocal: isAfter, inDiscoverMore: false };
    }
    const afterFocal = Boolean(cachedFocalPost && cachedFocalPost.tweetId === focalTweetId);
    return { focalTweetId, afterFocal, inDiscoverMore: false };
  }

  function extractTweetWithContext(articleEl, pageCtx, selfHandle, fallbackItem = null) {
    const replyCtx = getArticleReplyContext(articleEl, pageCtx);
    const item =
      extractTweetData(
        articleEl,
        replyCtx.focalTweetId ? { focalTweetId: replyCtx.focalTweetId, afterFocal: replyCtx.afterFocal } : {}
      ) || fallbackItem;
    if (!item) return null;
    if (selfHandle) item.selfHandle = selfHandle;
    if (item.isReply && !replyCtx.inDiscoverMore && cachedFocalPost && cachedFocalPost.tweetId === replyCtx.focalTweetId) {
      item.parentHandle = cachedFocalPost.handle;
      item.parentText = cachedFocalPost.text;
    }
    return item;
  }

  function evaluateFastLocalAndCache(item, selfHandle) {
    const localRes = evaluateLocalRules(item, localLists, { selfHandle });
    if (localRes.verdict === 'SLOP' || localRes.source !== 'allow') {
      return { resolved: localRes, isKnown: true };
    }

    const cached = readLocalVerdict(item.tweetId);
    if (cached) {
      const cachedMatched = normalizeHandle(cached.matchedHandle);
      const resolved =
        cachedMatched && localLists.whitelistSet.has(cachedMatched)
          ? {
              ...cached,
              verdict: 'ALLOW',
              scope: 'TWEET',
              source: 'whitelist',
              reason: 'Account in whitelist',
            }
          : cached;
      if (resolved.verdict === 'SLOP' && resolved.scope === 'ACCOUNT' && cachedMatched) {
        addLocalSessionAccount(cachedMatched);
      }
      return { resolved, isKnown: true };
    }

    return { resolved: localRes, isKnown: false };
  }

  function processArticle(
    articleEl,
    { forceReprocess = false, reapplyOnly = false, allowAsyncAi = true, pageCtx = null } = {}
  ) {
    if (!articleEl?.isConnected || !currentSettings.enabled || !localRulesReady) {
      return { changedVisibility: false };
    }

    const ctx = pageCtx || resolvePageContext();
    const selfHandle = detectSelfHandle();
    const existing = processedArticles.get(articleEl);
    const item = extractTweetWithContext(
      articleEl,
      ctx,
      selfHandle,
      reapplyOnly ? existing?.item || null : null
    );
    if (!item) return { changedVisibility: false };

    if (eatingControllers.has(articleEl) || autoCollapsingControllers.has(articleEl)) {
      if (existing && !isSameTweetNode(existing.item, item)) {
        if (existing.item?.tweetId && pageFilteredTweetIds.delete(existing.item.tweetId)) {
          syncBadgeCount();
        }
        restoreArticle(articleEl);
        articleEl.querySelectorAll('.antislop-report-wrap').forEach((n) => n.remove());
      } else {
        return { changedVisibility: false };
      }
    }

    const fingerprint = computeFingerprint(item);
    if (!reapplyOnly && !forceReprocess && existing && existing.fingerprint === fingerprint) {
      if (isRenderedDomIntact(articleEl, existing.renderedKey, item)) {
        confirmPageInterception(articleEl, item);
        return { changedVisibility: false };
      }
      if (existing.renderedKey === 'allow') {
        ensureReportButton(articleEl, item);
        return { changedVisibility: false };
      }
      applyDecision(articleEl, item, existing.result, fingerprint, { animate: false });
      return { changedVisibility: false };
    }

    if (existing && !isSameTweetNode(existing.item, item)) {
      if (existing.item?.tweetId && pageFilteredTweetIds.delete(existing.item.tweetId)) {
        syncBadgeCount();
      }
      restoreArticle(articleEl);
      articleEl.querySelectorAll('.antislop-report-wrap').forEach((n) => n.remove());
    } else if (existing?.item?.tweetId && existing.item.tweetId !== item.tweetId) {
      if (pageFilteredTweetIds.delete(existing.item.tweetId)) {
        syncBadgeCount();
      }
    }

    const prevState = articleEl.getAttribute?.('data-antislop-state');
    const { resolved, isKnown } = evaluateFastLocalAndCache(item, selfHandle);
    if (isKnown) {
      removeArticleFromPendingQueue(articleEl);
      applyDecision(articleEl, item, resolved, fingerprint, { animate: false });
      if (resolved.verdict === 'SLOP') enqueueLocalInterceptReport(item, resolved);
      return {
        changedVisibility: resolved.verdict === 'SLOP' && prevState !== articleEl.getAttribute?.('data-antislop-state'),
      };
    }

    if (reapplyOnly) {
      const prevResult = existing?.result;
      if (prevResult && !isDecisionAllowed(prevResult)) {
        applyDecision(articleEl, item, resolved, fingerprint, { animate: false });
      } else {
        applyDecision(articleEl, item, prevResult || resolved, fingerprint, { animate: false });
        return { changedVisibility: false };
      }
    } else {
      applyDecision(articleEl, item, resolved, fingerprint, { animate: false });
    }

    removeArticleFromPendingQueue(articleEl);
    if (allowAsyncAi && canQueryAi(item)) {
      pendingQueue.set(`${item.tweetId}:${fingerprint}`, { articleEl, item, fingerprint });
      if (!flushTimer) {
        flushTimer = setTimeout(flushQueue, AI_QUEUE_DEBOUNCE_MS);
      }
    }
    return { changedVisibility: false };
  }

  function scanTweets(options = {}) {
    const forceReprocess = typeof options === 'boolean' ? options : Boolean(options.forceReprocess);
    const reapplyOnly = typeof options === 'object' && Boolean(options.reapplyOnly);
    syncThemeAttr();
    handleRouteChangeIfNeeded();

    if (!currentSettings.enabled) {
      pendingQueue.clear();
      activeAiBatches.clear();
      hasCompletedScan = false;
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      pageFilteredTweetIds.clear();
      closeFloatingMenu();
      syncBadgeCount();
      withScrollAnchorPreserved(null, () => {
        document.querySelectorAll('.antislop-report-wrap').forEach((n) => n.remove());
        document.querySelectorAll(ARTICLE_SELECTOR).forEach(restoreArticle);
        updateHiddenStreakIndicators({ skipStabilize: true });
      });
      return;
    }

    if (!localRulesReady) return;
    if (scanTimer) {
      clearTimeout(scanTimer);
      scanTimer = null;
    }

    const articles = Array.from(document.querySelectorAll(ARTICLE_SELECTOR));
    const pageCtx = resolvePageContext(articles);
    const selfHandle = detectSelfHandle();
    const excludeFromAnchor = new Set();
    if ((window.scrollY || 0) > 20) {
      for (const art of articles) {
        const meta = processedArticles.get(art);
        const probeItem = extractTweetWithContext(art, pageCtx, selfHandle, reapplyOnly ? meta?.item || null : null);
        if (!probeItem) {
          excludeFromAnchor.add(art);
          continue;
        }
        const { resolved, isKnown } = evaluateFastLocalAndCache(probeItem, selfHandle);
        const effectiveRes = isKnown ? resolved : meta?.result || resolved;
        if (!isDecisionAllowed(effectiveRes) || art.getAttribute?.('data-antislop-state')) {
          excludeFromAnchor.add(art);
        }
      }
    }

    withScrollAnchorPreserved(excludeFromAnchor, () => {
      for (const art of articles) {
        processArticle(art, {
          forceReprocess,
          reapplyOnly,
          allowAsyncAi: true,
          pageCtx,
        });
      }

      hasCompletedScan = true;
      syncBadgeCount();
      updateHiddenStreakIndicators({ skipStabilize: true });
    });
  }

  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scanTweets(false);
    }, FALLBACK_SCAN_DEBOUNCE_MS);
  }

  function isOwnUiNode(node) {
    if (!node) return false;
    const nodeEl = node.nodeType === 1 ? node : node.parentElement;
    return Boolean(nodeEl?.closest?.('[data-antislop-ui="1"], .antislop-toast, .antislop-floating-menu'));
  }

  function getTabSummaryPayload() {
    if (handleRouteChangeIfNeeded()) scheduleScan();
    const pageFilteredCount = pageFilteredTweetIds.size;
    const checkComplete = hasCompletedScan && !scanTimer && pendingQueue.size === 0 && activeAiBatches.size === 0 &&
      !document.querySelector(
        'article[data-antislop-state="collapsing"], article[data-antislop-state="eating"]'
      );
    return { ok: true, pageFilteredCount, checkComplete };
  }

  function peekTweetInPage(tweetId) {
    if (!tweetId) return { ok: false, found: false };
    const idStr = String(tweetId);
    for (const node of document.querySelectorAll(ARTICLE_SELECTOR)) {
      const meta = processedArticles.get(node);
      const item = meta?.item || extractTweetData(node);
      if (item && String(item.tweetId || '') === idStr) {
        userExpandedTweetIds.add(idStr);
        if (meta?.result && !isDecisionAllowed(meta.result)) {
          const expandedKey = computeRenderedKey(item, meta.result);
          withScrollAnchorPreserved(new Set([node]), () => {
            renderExpandedArticle(node, item, meta.result, meta.fingerprint, expandedKey);
            updateHiddenStreakIndicators({ skipStabilize: true });
          });
        }
        const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
        node.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
        node.classList.add('antislop-peek-highlight');
        setTimeout(() => node.classList.remove('antislop-peek-highlight'), 2200);
        return { ok: true, found: true };
      }
    }
    return { ok: true, found: false };
  }

  async function init() {
    syncThemeAttr();
    preloadAssets();
    attachBodyThemeObserver();

    const onDocContentLoaded = () => {
      attachBodyThemeObserver();
      syncThemeAttr();
      if (localRulesReady) scanTweets(false);
    };
    const onDocClick = (e) => {
      if (!isOwnUiNode(e.target)) closeFloatingMenu();
    };
    const onDocKeydown = (e) => {
      if (e.key === 'Escape' && activeFloatingMenuKey) {
        e.preventDefault();
        closeFloatingMenu({ restoreFocus: true });
      }
    };
    const onWinScroll = () => {
      if (activeFloatingMenuKey) closeFloatingMenu();
    };
    const onRuntimeMsg = (msg, _sender, sendResponse) => {
      if (msg?.type === 'GET_TAB_SUMMARY') sendResponse(getTabSummaryPayload());
      else if (msg?.type === 'PEEK_TWEET') sendResponse(peekTweetInPage(msg.tweetId));
      return false;
    };
    const onStorageChange = (changes, areaName) => {
      if (areaName !== 'local') return;
      let needsFullScan = false;
      let needsLocalReapply = false;

      if (changes.antislop_settings) {
        const prev = currentSettings;
        const next = normalizeSettings(changes.antislop_settings.newValue || {});
        const nextUrl = resolveFlywheelUrl(next, DEFAULT_FLYWHEEL_URL);
        const aiConfigChanged =
          next.aiEnabled !== prev.aiEnabled ||
          next.aiApiKey !== prev.aiApiKey ||
          next.aiBaseUrl !== prev.aiBaseUrl ||
          next.aiModel !== prev.aiModel ||
          next.aiScanScope !== prev.aiScanScope ||
          next.flywheelEnabled !== prev.flywheelEnabled ||
          nextUrl !== effectiveFlywheelUrl;
        const reEnabled = !prev.enabled && next.enabled;
        const disabledNow = prev.enabled && !next.enabled;

        currentSettings = next;
        effectiveFlywheelUrl = nextUrl;

        if (aiConfigChanged) {
          pendingQueue.clear();
          activeAiBatches.clear();
          localVerdictCache.clear();
          needsFullScan = true;
        } else if (reEnabled || disabledNow) {
          needsFullScan = true;
        } else if (next.displayMode !== prev.displayMode) {
          needsLocalReapply = true;
        }
        lastSyncedBadgeCount = -1;
      }

      if (changes.antislop_whitelist) {
        localLists.whitelistSet = toHandleSet(changes.antislop_whitelist.newValue);
        rebuildEffectiveBlacklist();
        needsLocalReapply = true;
      }
      if (changes.antislop_blacklist) {
        rawRemoteBlacklist = toHandleSet(changes.antislop_blacklist.newValue);
        rebuildEffectiveBlacklist();
        needsLocalReapply = true;
      }
      if (changes.antislop_local_blacklist) {
        rawLocalBlacklist = toHandleSet(changes.antislop_local_blacklist.newValue);
        rebuildEffectiveBlacklist();
        needsLocalReapply = true;
      }
      if (changes.antislop_blocked_tweets) {
        localLists.blockedTweetsSet = toIdSet(changes.antislop_blocked_tweets.newValue);
        needsLocalReapply = true;
      }
      if (changes.antislop_allowed_tweets) {
        localLists.allowedTweetsSet = toIdSet(changes.antislop_allowed_tweets.newValue);
        needsLocalReapply = true;
      }

      if (needsFullScan) {
        scanTweets(true);
        syncBadgeCount();
      } else if (needsLocalReapply) {
        scanTweets({ reapplyOnly: true });
      }
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onDocContentLoaded, { once: true });
    }
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onDocKeydown);
    window.addEventListener('scroll', onWinScroll, { passive: true });
    if (typeof chrome !== 'undefined') {
      chrome.runtime?.onMessage?.addListener(onRuntimeMsg);
      chrome.storage?.onChanged?.addListener(onStorageChange);
    }

    const observer = new MutationObserver((mutations) => {
      if (handleRouteChangeIfNeeded()) scheduleScan();
      if (!bodyThemeObserver && document.body) {
        attachBodyThemeObserver();
      }

      let hasExternal = false;
      let addedNonArticleNode = false;
      const dirtyArticles = new Set();

      for (const m of mutations) {
        if (isOwnUiNode(m.target)) continue;
        const changedNodes = [...m.addedNodes, ...m.removedNodes];
        if (changedNodes.length > 0 && changedNodes.every(isOwnUiNode)) continue;
        hasExternal = true;

        const targetEl = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
        const enclosingArticle = targetEl?.closest?.(ARTICLE_SELECTOR);
        if (enclosingArticle) {
          dirtyArticles.add(enclosingArticle);
        }

        for (const node of m.addedNodes) {
          if (!node || node.nodeType !== 1 || isOwnUiNode(node)) continue;
          if (node.matches?.(ARTICLE_SELECTOR)) {
            dirtyArticles.add(node);
          } else {
            if (!node.closest?.(ARTICLE_SELECTOR)) {
              addedNonArticleNode = true;
            }
            if (node.querySelectorAll) {
              node.querySelectorAll(ARTICLE_SELECTOR).forEach((art) => dirtyArticles.add(art));
            }
          }
        }
      }

      if (dirtyArticles.size > 0 && currentSettings.enabled && localRulesReady) {
        const pageCtx = resolvePageContext();
        let anyVisibilityChanged = false;
        withScrollAnchorPreserved(dirtyArticles, () => {
          for (const art of dirtyArticles) {
            if (!art.isConnected) continue;
            const res = processArticle(art, { forceReprocess: false, allowAsyncAi: true, pageCtx });
            if (res?.changedVisibility) anyVisibilityChanged = true;
          }
          if (!pageCtx.newlyFoundFocal && !pageCtx.newlyFoundDiscoverMore) {
            if ((anyVisibilityChanged && getFocalTweetId()) || document.querySelector('.antislop-streak-bar')) {
              updateHiddenStreakIndicators({ skipStabilize: true });
            }
          }
        });
        if (pageCtx.newlyFoundFocal || pageCtx.newlyFoundDiscoverMore) {
          scanTweets(true);
        }
      } else {
        if (hasExternal && document.querySelector('.antislop-streak-bar')) {
          updateHiddenStreakIndicators();
        }
        if (
          addedNonArticleNode &&
          localRulesReady &&
          currentSettings.enabled &&
          getFocalTweetId() &&
          !cachedDiscoverMoreEl
        ) {
          const pageCtx = resolvePageContext();
          if (pageCtx.newlyFoundFocal || pageCtx.newlyFoundDiscoverMore) {
            scanTweets(true);
            return;
          }
        }
        if (hasExternal && (!localRulesReady || (getFocalTweetId() && !cachedFocalArticleEl))) {
          scheduleScan();
        }
      }
    });
    observer.observe(document.documentElement || document, { childList: true, subtree: true });

    window.__antislopCleanup = () => {
      observer.disconnect();
      if (bodyThemeObserver) {
        bodyThemeObserver.disconnect();
        bodyThemeObserver = null;
      }
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (scanTimer) {
        clearTimeout(scanTimer);
        scanTimer = null;
      }
      if (localInterceptTimer) {
        clearTimeout(localInterceptTimer);
        localInterceptTimer = null;
      }
      if (activeToastTimer) {
        clearTimeout(activeToastTimer);
        activeToastTimer = null;
      }
      cancelActiveStabilization();
      lastWrittenScrollY = null;
      pendingQueue.clear();
      localInterceptQueue.clear();
      document.removeEventListener('DOMContentLoaded', onDocContentLoaded);
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onDocKeydown);
      window.removeEventListener('scroll', onWinScroll);
      if (typeof chrome !== 'undefined') {
        chrome.runtime?.onMessage?.removeListener(onRuntimeMsg);
        chrome.storage?.onChanged?.removeListener(onStorageChange);
      }
      document.querySelectorAll(ARTICLE_SELECTOR).forEach(restoreArticle);
      document
        .querySelectorAll('.antislop-floating-menu, .antislop-toast, .antislop-streak-bar, .antislop-report-wrap, .antislop-eat-stage')
        .forEach((n) => n.remove());
      activeFloatingMenuAnchor = null;
      activeFloatingMenuKey = null;
      lastSyncedBadgeCount = -1;
      lastThemeAttr = '';
      resetDetailPageContext();
    };

    const localPromise = hydrateFromLocalStorage();
    const snapshotPromise = hydrateFromSnapshot();

    const hadLocalStorage = await localPromise;
    if (hadLocalStorage && localRulesReady) {
      scanTweets(true);
      syncBadgeCount();
    }

    await snapshotPromise;
    if (currentSettings.enabled) {
      scanTweets(hadLocalStorage ? { reapplyOnly: true } : true);
    } else {
      scanTweets(true);
    }
    syncBadgeCount();
  }

  init();
})();
