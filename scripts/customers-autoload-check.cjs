// 後台「客人名單」自動載入驗收（會員中心 P0，12/17）：真實 cloud-admin.html＋bundle，
// 所有 supabase.co 請求由本腳本回假資料（假會員、不連任何 Supabase、不碰真實客戶）。
// 用法：node scripts/customers-autoload-check.cjs [repoDir] [screenshotDir]
const path = require('path'), http = require('http'), fs = require('fs');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2] || '.'), shots = process.argv[3] || null;
const results = []; const step = async (name, fn) => { try { await fn(); results.push('PASS'); console.log('PASS', name); } catch (e) { results.push('FAIL'); console.log('FAIL', name, '-', e.message.split('\n')[0]); } };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)); fs.readFile(p, (e, b) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(b); }); });
const USER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', aud: 'authenticated', role: 'authenticated', email: 'owner@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp: 4102444800 })}.c2lnbmF0dXJl`;
const SESSION = { access_token: JWT, refresh_token: 'fake', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user: USER };
const MEMBERS = [
  { user_id: 'm1', email: 'amy@example.test', line_name: '假會員 Amy', created_at: '2026-12-01T02:00:00Z', orders: 2, paid_orders: 2, paid_total: 1500, last_paid_at: '2026-12-10T02:00:00Z' },
  { user_id: 'm2', email: 'bob@example.test', line_name: '假會員 Bob', created_at: '2026-12-05T02:00:00Z', orders: 0, paid_orders: 0, paid_total: 0 },
];

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  async function open({ delay = 0, failMembers = 0, viewport = { width: 1280, height: 900 } } = {}) {
    const page = await browser.newPage({ viewport });
    const calls = [];
    let membersFails = 0; // 「今天」頁也會讀會員，等它讀完才開始模擬失敗
    await page.addInitScript(s => { localStorage.setItem('wj_admin_auth', s); localStorage.setItem('wj_admin_remember', 'true'); }, JSON.stringify(SESSION));
    await page.route(/supabase\.co\//, async route => {
      const req = route.request(), url = new URL(req.url());
      const rpc = /\/rest\/v1\/rpc\/([a-z_]+)/.exec(url.pathname)?.[1];
      const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } })();
      calls.push(rpc ? `rpc:${rpc}${body.p_action ? ':' + body.p_action : ''}` : `${req.method()} ${url.pathname}`);
      const json = (data, status = 200, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(data) });
      if (delay) await new Promise(r => setTimeout(r, delay));
      if (url.pathname === '/auth/v1/user') return json(USER);
      if (url.pathname.startsWith('/auth/v1/')) return json({});
      if (rpc === 'store_admin_status') return json(true);
      if (rpc === 'admin_members') {
        if (body.p_action === 'list') { if (membersFails > 0) { membersFails--; return json({ code: 'XX000', message: 'fake failure' }, 500); } return json(MEMBERS.filter(m => !body.p_payload?.q || JSON.stringify(m).includes(body.p_payload.q))); }
        if (body.p_action === 'admins') return json([{ user_id: USER.id }]);
        return json(null);
      }
      if (rpc) return json(null);
      if (url.pathname.startsWith('/functions/v1/')) return json({ data: null });
      if (req.method() === 'GET' && url.pathname.startsWith('/rest/v1/')) return json([], 200, { 'content-range': '0-0/0' });
      return json([]);
    });
    page.on('pageerror', e => calls.push('PAGEERROR ' + e.message));
    await page.goto(base + '/cloud-admin.html');
    await page.waitForFunction(() => !document.getElementById('todayWorkspace')?.hidden, null, { timeout: 15000 });
    await page.waitForFunction(() => !document.querySelector('#loginButton')?.disabled || true);
    await idle(page); await page.waitForTimeout(400); membersFails = failMembers;
    return { page, calls };
  }
  const memberCount = page => page.locator('.member-card').count();
  const message = page => page.locator('#message').textContent();
  const idle = page => page.waitForFunction(() => !document.getElementById('tabCustomers').disabled, null, { timeout: 15000 });

  await step('首次進入客人名單：會員卡自動出現（不用按重新整理）', async () => {
    const { page, calls } = await open();
    await idle(page); await page.waitForTimeout(300);
    await page.click('#tabCustomers');
    await page.waitForFunction(() => !document.getElementById('customersWorkspace').hidden, null, { timeout: 15000 });
    await idle(page); await page.waitForTimeout(500);
    const n = await memberCount(page), msg = await message(page);
    console.log('   cards=', n, 'message=', JSON.stringify(msg), 'list calls=', calls.filter(c => c === 'rpc:admin_members:list').length);
    if (shots) await page.screenshot({ path: path.join(shots, 'customers-first.png'), fullPage: false });
    if (n !== 2) throw Error(`會員卡 ${n} 張（應為 2），訊息：${msg}`);
    await page.close();
  });

  await step('離開超過 10 秒再回來：自動重新讀取', async () => {
    const { page, calls } = await open();
    await idle(page); await page.click('#tabCustomers'); await idle(page); await page.waitForTimeout(400);
    const before = calls.filter(c => c === 'rpc:admin_members:list').length;
    await page.click('#tabToday'); await idle(page); await page.waitForTimeout(10500); // 超過 10 秒防重複時間
    await page.click('#tabCustomers'); await idle(page); await page.waitForTimeout(400);
    const after = calls.filter(c => c === 'rpc:admin_members:list').length;
    console.log('   list calls before/after=', before, after);
    if (after <= before) throw Error('第二次進入沒有重新讀取會員');
    if (await memberCount(page) !== 2) throw Error('會員卡數不對');
    await page.close();
  });


  await step('顯示最後更新時間（台北）', async () => {
    const { page } = await open();
    await idle(page); await page.click('#tabCustomers'); await page.waitForSelector('.member-card');
    const t = await page.locator('.member-view:not([hidden]) .member-status').textContent();
    if (!/^最後更新 \d{2}:\d{2}:\d{2}（台北）$/.test(t)) throw Error('狀態文字：' + t);
    await page.close();
  });

  await step('網路延遲：先顯示「讀取會員中…」再出現資料', async () => {
    const { page } = await open({ delay: 1500 });
    await idle(page); await page.click('#tabCustomers');
    await page.waitForSelector('.member-view:not([hidden]) .member-status.is-loading', { timeout: 3000 });
    const t = await page.locator('.member-view:not([hidden]) .member-status').textContent();
    if (!/讀取會員中/.test(t)) throw Error('讀取中文字：' + t);
    if (shots) await page.screenshot({ path: path.join(shots, 'customers-loading.png') });
    await page.waitForSelector('.member-card', { timeout: 10000 });
    await page.close();
  });

  await step('讀取失敗：顯示原因與「重試」，按了就恢復', async () => {
    const { page } = await open({ failMembers: 1 });
    await idle(page); await page.click('#tabCustomers');
    await page.waitForSelector('.member-view:not([hidden]) .member-status.is-error', { timeout: 5000 });
    const t = await page.locator('.member-view:not([hidden]) .member-status').textContent();
    if (!/會員讀取失敗/.test(t)) throw Error('失敗文字：' + t);
    if (shots) await page.screenshot({ path: path.join(shots, 'customers-error.png') });
    await page.click('.member-view:not([hidden]) .member-status button');
    await page.waitForSelector('.member-card', { timeout: 5000 });
    await page.close();
  });

  await step('10 秒內快速來回切換 3 次：只送 1 次會員請求', async () => {
    const { page, calls } = await open();
    await idle(page);
    for (let i = 0; i < 3; i++) { await page.click('#tabCustomers'); await page.waitForTimeout(150); await page.click('#tabToday'); await idle(page); }
    await page.click('#tabCustomers'); await page.waitForSelector('.member-card');
    const n = calls.filter(c => c === 'rpc:admin_members:admins').length; // 只有客人名單會讀 admins；「今天」頁只讀 list
    console.log('   list calls=', n);
    if (n !== 1) throw Error('會員請求 ' + n + ' 次');
    await page.close();
  });

  await step('「重新整理」一定重讀；排序與搜尋條件切換頁面後保留', async () => {
    const { page, calls } = await open();
    await idle(page); await page.click('#tabCustomers'); await page.waitForSelector('.member-card');
    await page.selectOption('.member-tools select', 'joined');
    await page.fill('.member-tools input[type=search]', 'Bob'); await page.locator('.member-tools input[type=search]').dispatchEvent('change');
    await page.waitForFunction(() => document.querySelectorAll('.member-card').length === 1);
    const before = calls.filter(c => c === 'rpc:admin_members:list').length;
    await page.click('.member-tools button'); await page.waitForTimeout(400);
    if (calls.filter(c => c === 'rpc:admin_members:list').length !== before + 1) throw Error('重新整理沒有重讀');
    await page.click('#tabToday'); await idle(page); await page.waitForTimeout(10500);
    await page.click('#tabCustomers'); await page.waitForTimeout(600);
    const q = await page.inputValue('.member-tools input[type=search]'), sort = await page.inputValue('.member-tools select');
    const cards = await page.locator('.member-card').count();
    if (q !== 'Bob' || sort !== 'joined' || cards !== 1) throw Error(`q=${q} sort=${sort} cards=${cards}`);
    await page.close();
  });

  await step('進頁不下載舊版名單與 CRM；展開「更多」才讀', async () => {
    const { page, calls } = await open();
    await idle(page); const start = calls.length;
    await page.click('#tabCustomers'); await page.waitForSelector('.member-card'); await page.waitForTimeout(300);
    const heavy = () => calls.slice(start).filter(c => /GET \/rest\/v1\/(orders|crm_|customer_history_purchases|customer_profiles)/.test(c));
    if (heavy().length) throw Error('進頁就讀了：' + heavy().join(','));
    await page.click('details.fold-legacy > summary'); await page.waitForTimeout(800);
    const afterLegacy = heavy();
    if (!afterLegacy.some(c => /customer_profiles/.test(c))) throw Error('展開舊版名單沒讀資料');
    if (afterLegacy.some(c => /crm_identities|crm_inquiries|crm_tags/.test(c))) throw Error('還沒展開 CRM 就讀了 CRM');
    await page.click('details.fold-crm > summary'); await page.waitForTimeout(800);
    if (!heavy().some(c => /crm_identities/.test(c))) throw Error('展開 CRM 沒讀 CRM');
    const sum = await page.locator('#customerSummary').textContent();
    if (!/更新 \d{2}:\d{2}/.test(sum)) throw Error('舊版名單沒有更新時間：' + sum);
    await page.close();
  });

  for (const w of [320, 375, 390, 430]) await step(`手機 ${w}px：狀態列與會員卡不溢出`, async () => {
    const { page } = await open({ viewport: { width: w, height: 800 } });
    await idle(page); await page.click('#tabCustomers'); await page.waitForSelector('.member-card');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (shots && w === 390) await page.screenshot({ path: path.join(shots, 'customers-390.png') });
    if (over > 0) throw Error('橫向溢出 ' + over + 'px');
    await page.close();
  });

  await browser.close(); server.close();
  console.log(`${results.filter(r => r === 'PASS').length}/${results.length} passed`);
})();
