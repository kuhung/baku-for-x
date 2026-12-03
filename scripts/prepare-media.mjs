#!/usr/bin/env node
// Build screenshot inputs from the shipping extension HTML, CSS and JavaScript.
// Only the Chrome API/data and the X host page are fixtures. No UI is redrawn.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { createHash } from 'node:crypto';

const root = resolve(import.meta.dirname, '..');
const output = resolve(root, 'dist/media');
mkdirSync(output, { recursive: true });
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const version = JSON.parse(read('package.json')).version;
const assetMap = {};
for (const folder of ['icons', 'assets']) {
  for (const name of readdirSync(resolve(root, 'extension', folder))) {
    if (!/\.(png|webp)$/.test(name)) continue;
    assetMap[`${folder}/${name}`] = `data:image/${extname(name).slice(1)};base64,${readFileSync(resolve(root, 'extension', folder, name)).toString('base64')}`;
  }
}
const script = (code) => `<script>${code.replaceAll('</script', '<\\/script')}</script>`;
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

const entries = [
  ['demo_prompts', '留言领取 100 个 AI 提示词，转发并关注后私信发你。', 'TWEET', 'ai'],
  ['demo_airdrop', 'Airdrop is LIVE. Reply with your wallet to claim free tokens.', 'ACCOUNT', 'blacklist'],
  ['demo_reply', 'Congratulations on this incredible milestone! Keep building!', 'TWEET', 'user_block'],
].map(([handle, text, scope, source], i) => ({
  tweetId: String(1800000000000000 + i), handle, matchedHandle: handle, text, scope, source,
  verdict: 'SLOP', interceptedAt: `2026-12-03T10:${String(20 - i).padStart(2, '0')}:00.000Z`,
}));

function fixture({ enabled = true, displayMode = 'hide', count = 138, eat = false } = {}) {
  const lastSeenStageId = count >= 2500 ? 'astral' : count >= 500 ? 'sage' : count >= 100 ? 'baku' : count >= 10 ? 'scout' : 'fawn';
  return script(`
    const assets = ${JSON.stringify(assetMap)};
    const state = {ok:true, settings:{enabled:${enabled},displayMode:${JSON.stringify(displayMode)},badgeMode:'corner',flywheelEnabled:true,aiEnabled:false,aiScanScope:'replies',syncIntervalMinutes:15},
      effectiveFlywheelUrl:'https://anti-slop-flywheel.kuhung.workers.dev',
      stats:{filteredCount:${count},lastSeenStageId:${JSON.stringify(lastSeenStageId)},backendOnline:true,lastSyncAt:'2026-12-03T10:20:00.000Z',remoteSlopPostCount:24},
      blacklistCount:2,effectiveBlacklist:['demo_airdrop','demo_spam'],remoteBlacklist:['demo_airdrop'],localBlacklist:['demo_spam'],whitelist:['demo_developer'],
      accountInterceptCounts:{demo_airdrop:3,demo_spam:1},recentIntercepted:${JSON.stringify(entries)}};
    const blockedTweets=${JSON.stringify(eat?[]:['1800000000000001'])};
    const noEvent={addListener(){},removeListener(){}};
    const stored={antislop_settings:state.settings,antislop_blacklist:state.remoteBlacklist,antislop_local_blacklist:state.localBlacklist,antislop_whitelist:state.whitelist,antislop_blocked_tweets:blockedTweets,antislop_allowed_tweets:[]};
    window.__mediaCalls=[];
    const replaceState=history.replaceState.bind(history);history.replaceState=(a,b,c)=>{if(location.protocol!=='about:')replaceState(a,b,c)};
    const setAttribute=HTMLImageElement.prototype.setAttribute;HTMLImageElement.prototype.setAttribute=function(k,v){return setAttribute.call(this,k,k==='src'?(assets[String(v).startsWith('../')?String(v).slice(3):String(v)]||v):v)};
    window.chrome={runtime:{getManifest:()=>({version:${JSON.stringify(version)}}),getURL:p=>assets[p]||p,onMessage:noEvent,
      sendMessage(msg,cb){window.__mediaCalls.push(msg.type);let result={ok:true};
        if(msg.type==='GET_STATE'||msg.type==='GET_DASHBOARD_DATA')result=state;
        if(msg.type==='GET_CLIENT_SNAPSHOT')result={...state,remoteBlacklist:state.remoteBlacklist,blockedTweets};
        if(msg.type==='CLASSIFY_BATCH')result={ok:true,results:msg.items.map(x=>({...x,verdict:'ALLOW',scope:'TWEET',source:'allow'}))};
        if(msg.type==='UPDATE_SETTINGS')Object.assign(state.settings,msg.settings);
        if(msg.type==='REPORT_SLOP')result={ok:true};
        queueMicrotask(()=>cb?.(result));}},
      tabs:{query(q,cb){cb([{id:1,url:'https://x.com/home'}])},sendMessage(id,msg,cb){cb({ok:true,pageFilteredCount:12})},create(){},update(){}},
      permissions:{contains(q,cb){cb(true)}},
      storage:{onChanged:noEvent,local:{get(keys,cb){const value=Object.fromEntries(keys.map(k=>[k,stored[k]]));cb?.(value);return Promise.resolve(value)},set(){return Promise.resolve()}}}};
    window.fetch=()=>Promise.reject(new Error('Screenshot fixture: networking disabled'));
    window.__mediaErrors=[];window.addEventListener('error',e=>window.__mediaErrors.push(e.message));
  `);
}

function app(page, options = {}) {
  let html = read(`extension/src/${page}.html`);
  html = html.replace(/<link rel="stylesheet" href="([^"]+)"\s*\/>/g, (_, name) => `<style>${read(`extension/src/${name}`)}</style>`);
  html = html.replace(/<link[^>]+>/g, '');
  html = html.replace(/src="\.\.\/([^"]+)"/g, (_, path) => `src="${assetMap[path]}"`);
  html = html.replace('</head>', `${fixture(options)}</head>`);
  html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, name) => script(read(`extension/src/${name}`)));
  html = html.replace('</head>', '<style>*,*::before,*::after{animation:none!important;transition:none!important}html{scrollbar-width:none;padding:0!important}</style></head>');
  if (page === 'dashboard' && options.tab) {
    html = html.replace('</body>', `${script(`document.addEventListener('DOMContentLoaded',()=>{document.querySelector('[data-tab="${options.tab}"]').click()})`)}</body>`);
  }
  return html;
}

const posts = [
  ['demo_developer', '终于找到一个稳定的小需求。你们最早的用户从哪里来？'],
  ['demo_prompts', entries[0].text],
  ['demo_airdrop', entries[1].text],
  ['demo_builder', '我最早的用户来自开源仓库。把一个具体问题做透，比功能数量有用。'],
];
function xpage(options = {}) {
  const hostCss = `html,body{padding:0!important;margin:0;background:#15202b;color:#e7e9ea;font:14px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}*{box-sizing:border-box}a{color:inherit;text-decoration:none}header{font-size:19px;font-weight:700;padding:16px 20px;border-bottom:1px solid #38444d}article{padding:9px 20px;border-bottom:1px solid #38444d}p{margin:7px 0}.identity{display:flex;gap:10px;align-items:center}.avatar{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:#223b40;color:#e9f6f2;font-weight:700}.handle{color:#8b98a5;font-size:13px}[role=group]{display:flex;align-items:center;justify-content:space-between;color:#8b98a5;font-size:12px;height:26px}.meta{padding:0 20px;color:#8b98a5;font-size:12px}.note{color:#8b98a5;font-size:12px}.antislop-toast{bottom:18px;max-width:calc(100vw - 24px);padding:8px 10px;gap:8px;font-size:12px}.antislop-toast-text{white-space:normal}`;
  const items = posts.map(([handle, text], i) => `<div data-testid="cellInnerDiv"><div><article data-testid="tweet" role="article"><div class="identity"><span class="avatar">${handle.endsWith('airdrop') ? 'A' : 'B'}</span><div data-testid="User-Name"><a href="https://x.com/${handle}">演示账号 ${i+1}</a><div><a class="handle" href="https://x.com/${handle}">@${handle}</a> · <a href="https://x.com/${handle}/status/${1800000000000000+i}"><time datetime="2026-12-03T10:00:00Z">2 小时</time></a></div></div></div><div data-testid="tweetText"><p>${text}</p></div><div role="group"><span>♡ 12</span><span>↻ 3</span><span>▥ 160</span><span>↗</span></div></article></div></div>`).join('');
  let actions = '';
  if(options.eat) actions = script(`document.addEventListener('DOMContentLoaded',()=>{const timer=setInterval(()=>{const btn=document.querySelectorAll('.antislop-report-trigger')[1];if(btn){clearInterval(timer);btn.click()}},20)})`);
  return `<!doctype html><html><head><meta charset="utf-8"><style>${hostCss}${read('extension/src/content.css')}</style>${fixture(options)}</head><body><header>帖子与回复</header><p class="meta">X 页面演示数据 · 原生插件控件</p>${items}${script(read('extension/src/shared.js'))}${script(read('extension/src/content.js'))}${actions}</body></html>`;
}

const popup = app('popup');
const dash = app('dashboard');
const cloud = app('dashboard', { tab: 'cloud' });
const frame = (html, w, h) => `<iframe width="${w}" height="${h}" srcdoc="${escape(html)}" style="border:0;display:block;border-radius:12px" scrolling="no"></iframe>`;
const caption = (title, desc = '') => `<div class="caption"><h1>${title}</h1><p>${desc}</p></div>`;
function sheet(w, h, content, css = '') {
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{padding:0!important;margin:0;width:${w}px;height:${h}px;overflow:hidden;background:#0f1716;color:#e9f6f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}*{box-sizing:border-box}.caption{padding:36px 48px 24px}h1{font-size:36px;line-height:1.2;letter-spacing:-.02em;margin:0}p{font-size:17px;line-height:1.5;color:#9db3ae;margin:12px 0 0}.grid{display:flex;gap:28px;margin:0 48px;align-items:start}.label{font-size:14px;color:#9db3ae;margin-bottom:12px}.foot{position:absolute;bottom:18px;left:48px;font-size:12px;color:#9db3ae}.pill{background:#22302d;border-radius:12px;padding:24px}.pill h2{font-size:24px;margin:0 0 10px}.pill p{font-size:16px}.logo{width:36px;height:36px;vertical-align:middle;margin-right:12px}${css}</style></head><body>${content}<div class="foot">静貘 · Baku v${version}　｜　由插件源码渲染 · 演示数据</div></body></html>`;
}
const assets = [];
function emit(name, width, height, html, destinations) {
  writeFileSync(resolve(output, `${name}.html`), html);
  assets.push({ name, width, height, html: `dist/media/${name}.html`, destinations });
}
emit('01-x-before-after',1280,800,sheet(1280,800,caption('水帖收起，留下真正的对话。','同一组演示帖子，展示插件开启前后的真实显示结果。')+`<div class="grid"><div><div class="label">开启前</div>${frame(xpage({enabled:false}),578,580)}</div><div><div class="label">开启静貘</div>${frame(xpage(),578,580)}</div></div>`),['docs/assets/store/01-x-before-after.png']);
emit('02-one-click-eat-and-mask',1280,800,sheet(1280,800,caption('漏网的点一下，误拦的随时放行。','一键吞帖和毛玻璃遮罩，均使用真实内容脚本。')+`<div class="grid"><div><div class="label">手动吞帖 · 底部可撤销</div>${frame(xpage({eat:true}),578,580)}</div><div><div class="label">遮罩模式 · 展开与放行</div>${frame(xpage({displayMode:'mask'}),578,580)}</div></div>`),['docs/assets/store/02-one-click-eat-and-mask.png']);
emit('03-popup-and-stages',1280,800,sheet(1280,800,caption('点开弹窗，最近拦截一眼可查。','默认深色。查看本页和累计拦截，直接放行或信任账号。')+`<div class="grid">${frame(popup,360,550)}<div style="flex:1" class="pill"><h2>简洁貘标识，保留五阶段进度。</h2><p>幼貘 → 寻貘 → 静貘 → 禅貘 → 栖星</p><p>0 / 10 / 100 / 500 / 2,500 条</p><p style="margin-top:32px">本页与累计统计</p><p>最近三条拦截记录</p><p>放行单条，或信任整个账号</p><p>一键打开管理台</p></div></div>`),['docs/assets/store/03-popup-and-stages.png']);
emit('04-dashboard-audit',1280,800,sheet(1280,800,caption('每次拦截，都能回头核对。','检索记录、放行单条、信任账号，保留你对时间线的控制。')+`<div style="margin:0 40px">${frame(dash,1200,600)}</div>`),['docs/assets/store/04-dashboard-audit.png']);
emit('05-privacy-and-modes',1280,800,sheet(1280,800,caption('按你的习惯，选择运行方式。','无痕隐藏或遮罩、共享判别或纯本机名单，都在管理台里。')+`<div style="margin:0 40px">${frame(cloud,1200,600)}</div>`),['docs/assets/store/05-privacy-and-modes.png']);
const hero = sheet(1600,900,`<div style="position:absolute;left:72px;top:90px;width:620px"><div style="font-size:24px;font-weight:600"><img class="logo" src="${assetMap['icons/icon128.png']}">静貘 Baku</div><h1 style="font-size:64px;margin-top:48px">吞掉水帖，<br>还你清净。</h1><p style="font-size:22px;margin-top:28px">X 时间线与评论区过滤扩展<br>Chrome / Edge · 免费开源</p><div class="pill" style="margin-top:44px"><h2>最近拦截，可查可撤销。</h2><p>默认深色 · 一键吞帖 · 放行与信任</p></div></div><div style="position:absolute;right:110px;top:120px">${frame(popup,360,580)}</div>`);
emit('baku-hero-banner',1600,900,hero,['docs/assets/baku-hero-banner.png','site/public/assets/baku-hero-banner-v024.png']);
emit('baku-store-promo-1280x800',1280,800,sheet(1280,800,caption('吞掉水帖，还你清净。','静貘 · Baku　Chrome / Edge 免费开源扩展')+`<div class="grid"><div style="width:390px;padding-top:30px"><h1 style="font-size:48px">安静过滤，<br>随时纠错。</h1><p style="margin-top:30px">自动收起 AI 模板回复、<br>复制式捧场与推广引流帖。</p><p style="margin-top:30px">查看拦截记录，<br>一键放行或信任账号。</p></div>${frame(popup,360,550)}<div style="width:260px;padding-top:30px"><h2>默认深色</h2><p>霁青与墨绿</p><h2 style="margin-top:45px">保留控制</h2><p>每条都能核对</p></div></div>`),['docs/assets/baku-store-promo-1280x800.png']);
emit('baku-store-marquee-1400x560',1400,560,sheet(1400,560,`<div style="position:absolute;left:64px;top:64px;width:760px"><div style="font-size:22px;font-weight:600">静貘 Baku</div><h1 style="font-size:56px;margin-top:38px">吞掉水帖，还你清净。</h1><p style="font-size:23px;margin-top:24px">X 时间线与评论区过滤扩展</p><p style="font-size:20px;margin-top:36px">Chrome / Edge · 免费开源</p></div><div style="position:absolute;left:1000px;top:38px;transform:scale(.8);transform-origin:top left">${frame(popup,360,570)}</div>`),['docs/assets/baku-store-marquee-1400x560.png']);
emit('baku-store-tile-440x280',440,280,sheet(440,280,`<div style="padding:22px 24px 0;position:relative;z-index:1"><div style="font-size:17px;font-weight:600">静貘 Baku</div><h1 style="font-size:28px;margin-top:20px;width:170px">吞掉水帖，<br>还你清净。</h1><p style="font-size:13px;width:175px">Chrome / Edge<br>免费开源</p></div><div style="position:absolute;left:220px;top:24px;transform:scale(.56);transform-origin:top left">${frame(popup,360,460)}</div>`,'.foot{left:24px;font-size:9px;bottom:10px}'),['docs/assets/baku-store-tile-440x280.png']);
emit('popup-dark',360,540,popup,['site/public/assets/popup-dark-v024.png','docs/assets/screens/popup-dark.png']);
emit('dashboard-dark',1200,640,dash,['site/public/assets/dashboard-dark-v024.png','docs/assets/screens/dashboard-dark.png']);
emit('cloud-dark',1200,1100,cloud,['docs/assets/screens/cloud-dark.png']);
for(const [n,count] of [0,10,100,500,2500].entries())emit(`stage-${n+1}`,360,540,app('popup',{count}),[`docs/assets/screens/stage-${n+1}.png`]);
const hashes = Object.fromEntries(['tokens.css','popup.html','popup.css','popup.js','dashboard.html','dashboard.css','dashboard.js','shared.js','content.js','content.css'].map(name=>[name,createHash('sha256').update(read(`extension/src/${name}`)).digest('hex')]));
writeFileSync(resolve(output,'manifest.json'),JSON.stringify({version,fixture:'Deterministic demonstration data; no live user data or network calls.',sourceHashes:hashes,assets},null,2)+'\n');
console.log(`Prepared ${assets.length} screenshot inputs in dist/media/`);
