// 後台會員編號驗收（會員中心 P1，12/17）：真實 cloud-admin.html＋bundle，
// 所有 supabase.co 請求由本腳本回假資料（假會員、不連任何 Supabase、不碰真實客戶）。
// 用法：node scripts/member-numbers-check.cjs [repoDir] [screenshotDir]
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
// A／T／M（第九階段）：m2 曾被誤標成測試帳號（T000002 作廢）後改回正式會員；m3 是測試帳號 T000001。
const NUMBERS = [{ user_id: 'm3', prefix: 'T', member_no: 1, code: 'T000001', kind: 'test', former: [] }, { user_id: 'm1', prefix: 'M', member_no: 1, code: 'M000001', kind: 'customer', former: [] }, { user_id: 'm2', prefix: 'M', member_no: 2, code: 'M000002', kind: 'customer', former: ['T000002'] }];
const INTERNAL = { admins: [{ user_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@example.test', code: 'A000001', has_permission: true, is_owner: true }, { user_id: 'x2', email: 'helper@example.test', code: 'A000002', has_permission: false, is_owner: false }], tests: [{ user_id: 'm3', email: 'test@example.test', email_at_mark: 'test@example.test', note: '測試帳號 1', code: 'T000001' }], test_emails: [], paid_orders: [{ order_id: 'o9', code: 'WJTEST1', kind: 'test', amount: 500, created_at: '2026-12-01T02:00:00Z' }] };
const MEMBERS = [
  { user_id: 'm1', email: 'amy@example.test', line_name: '假會員 Amy', created_at: '2026-12-01T02:00:00Z', orders: 2, paid_orders: 2, paid_total: 1500, last_paid_at: '2026-12-10T02:00:00Z' },
  { user_id: 'm2', email: 'bob@example.test', line_name: '假會員 Bob', admin_nickname: '阿伯', created_at: '2026-12-05T02:00:00Z', orders: 0, paid_orders: 0, paid_total: 0 },
  { user_id: 'm3', email: 'test@example.test', line_name: '測試帳號', created_at: '2026-12-06T02:00:00Z', orders: 1, paid_orders: 1, paid_total: 500, last_paid_at: '2026-12-06T02:00:00Z' },
  { user_id: 'm4', email: 'testudo@example.test', line_name: 'test 王小明', created_at: '2026-12-07T02:00:00Z', orders: 0, paid_orders: 0, paid_total: 0 },
];

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  async function open({ role = 'owner', viewport = { width: 1280, height: 900 } } = {}) {
    const ctx = await browser.newContext({ viewport, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    const calls = [];
    await page.addInitScript(s => { localStorage.setItem('wj_admin_auth', s); localStorage.setItem('wj_admin_remember', 'true'); }, JSON.stringify(SESSION));
    await page.route(/supabase\.co\//, async route => {
      const req = route.request(), url = new URL(req.url());
      const rpc = /\/rest\/v1\/rpc\/([a-z_]+)/.exec(url.pathname)?.[1];
      const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } })();
      calls.push(rpc ? `rpc:${rpc}${body.p_action ? ':' + body.p_action : ''}${body.p_payload?.q ? ':q=' + body.p_payload.q : ''}` : `${req.method()} ${url.pathname}`);
      const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
      if (url.pathname === '/auth/v1/user') return json(USER);
      if (url.pathname.startsWith('/auth/v1/')) return json({});
      if (rpc === 'store_admin_status') return json(true);
      if (rpc === 'admin_members') {
        if (body.p_action === 'list') { const q = body.p_payload?.q; return json(q ? MEMBERS.filter(m => JSON.stringify(m).includes(q)) : MEMBERS); }
        if (body.p_action === 'admins') return json([{ user_id: USER.id }, { user_id: 'x2' }]);
        return json([]); // orders、history：真實系統回空陣列
      }
      if (rpc === 'owner_members') {
        if (role !== 'owner') return json({ code: '42501', message: 'insufficient_privilege', details: null, hint: null }, 403);
        if (body.p_action === 'numbers') return json({ rows: NUMBERS, backfilled_at: '2026-12-17T00:00:00Z' });
        if (body.p_action === 'internal') return json(INTERNAL);
        return json({ ok: true });
      }
      if (rpc) return json(null);
      if (req.method() === 'GET' && url.pathname.startsWith('/rest/v1/')) return json([]);
      return json([]);
    });
    page.on('pageerror', e => calls.push('PAGEERROR ' + e.message));
    await page.goto(base + '/cloud-admin.html');
    await page.waitForFunction(() => !document.getElementById('todayWorkspace')?.hidden, null, { timeout: 15000 });
    await page.waitForFunction(() => !document.getElementById('tabCustomers').disabled, null, { timeout: 15000 });
    await page.click('#tabCustomers'); await page.waitForSelector('.member-card'); await page.waitForTimeout(300);
    return { page, calls, ctx };
  }
  const texts = page => page.locator('.member-card').allTextContents();

  await step('Jacky 本人：會員卡顯示編號；測試帳號不在正式名單、不計入人數；名字含 test 的正式會員照常顯示', async () => {
    const { page, ctx } = await open();
    const t = await texts(page);
    if (!t.some(x => x.includes('M000001') && x.includes('Amy'))) throw Error('沒有 M000001：' + t.join(' / '));
    if (t.some(x => x.includes('測試帳號'))) throw Error('測試帳號出現在正式名單');
    if (!t.some(x => x.includes('test 王小明'))) throw Error('名字含 test 的正式會員被誤排');
    const sum = await page.locator('.member-summary').textContent();
    if (!/^3 位會員/.test(sum)) throw Error('人數：' + sum);
    if (shots) await page.screenshot({ path: path.join(shots, 'p1-owner-list.png') });
    await ctx.close();
  });

  await step('會員編號搜尋（M2、m000002）只找到該會員，而且不送到伺服器搜尋', async () => {
    const { page, calls, ctx } = await open();
    for (const q of ['M2', 'm000002']) {
      await page.fill('.member-tools input[type=search]', q); await page.locator('.member-tools input[type=search]').dispatchEvent('change');
      await page.waitForTimeout(400);
      const t = await texts(page);
      if (t.length !== 1 || !t[0].includes('M000002')) throw Error(q + '：' + t.join(' / '));
    }
    if (calls.some(c => /:q=m/i.test(c))) throw Error('編號被送去伺服器搜尋：' + calls.filter(c => /:q=/.test(c)));
    await ctx.close();
  });

  await step('會員頁：顯示編號、一鍵複製編號與「編號｜名稱」（有備註名用備註名）', async () => {
    const { page, ctx } = await open();
    await page.locator('.member-card', { hasText: 'M000002' }).click();
    await page.waitForSelector('dialog.member-page[open]');
    const info = await page.locator('dialog.member-page .member-info').textContent();
    if (!info.includes('會員編號（內部）M000002')) throw Error('會員頁：' + info);
    if (!info.includes('舊編號（已作廢、不重用）T000002')) throw Error('會員頁沒有舊編號：' + info);
    if (info.includes('內部分類')) throw Error('正式會員不該顯示內部分類');
    await page.click('dialog.member-page .member-copy button:nth-child(1)');
    if (await page.evaluate(() => navigator.clipboard.readText()) !== 'M000002') throw Error('複製編號');
    await page.click('dialog.member-page .member-copy button:nth-child(2)');
    const c2 = await page.evaluate(() => navigator.clipboard.readText());
    if (c2 !== 'M000002｜阿伯') throw Error('複製編號｜名稱：' + c2);
    if (shots) await page.screenshot({ path: path.join(shots, 'p1-member-page.png') });
    const msg = await page.locator('#message').textContent();
    if (/Cannot read|TypeError/.test(msg)) throw Error('頁面錯誤：' + msg);
    await ctx.close();
  });

  await step('內部帳號區：管理員（標出 Jacky 本人）、測試帳號、內部帳號已收款訂單、標記表單', async () => {
    const { page, ctx } = await open();
    await page.click('.member-admins button'); await page.waitForSelector('.member-mark-test'); // P3 起內部帳號是獨立分頁，名單底下是連結
    const t = await page.locator('.member-internal').textContent();
    for (const w of ['管理員 2 位', 'A000001　owner@example.test（Jacky 本人）', 'A000002　helper@example.test（目前沒有管理權限，分類仍是管理員）', '測試帳號 1 位', 'T000001　test@example.test・測試帳號 1', 'WJTEST1｜測試｜NT$500', '完整 Email']) if (!t.includes(w)) throw Error('缺：' + w);
    if (shots) await page.screenshot({ path: path.join(shots, 'p1-internal.png'), fullPage: true });
    await ctx.close();
  });

  await step('另一位管理員：資料庫拒絕 → 畫面完全沒有編號、沒有內部帳號區，名單照舊', async () => {
    const { page, calls, ctx } = await open({ role: 'other' });
    const html = await page.locator('#customersWorkspace').innerHTML();
    if (/[ATM]00000\d/.test(html)) throw Error('出現會員編號');
    if (await page.locator('.member-internal').count()) throw Error('出現內部帳號區');
    if ((await texts(page)).length !== 4) throw Error('名單筆數不對（非 owner 不知道誰是測試帳號，照舊顯示）');
    const n = calls.filter(c => c === 'rpc:owner_members:numbers').length;
    await page.click('.member-tools button'); await page.waitForTimeout(500);
    if (calls.filter(c => c === 'rpc:owner_members:numbers').length !== n) throw Error('被拒後還一直重問');
    if (calls.some(c => c.startsWith('PAGEERROR'))) throw Error(calls.find(c => c.startsWith('PAGEERROR')));
    await ctx.close();
  });

  for (const w of [320, 390]) await step(`手機 ${w}px：編號標籤與內部帳號區不溢出`, async () => {
    const { page, ctx } = await open({ viewport: { width: w, height: 800 } });
    await page.click('.member-admins button'); await page.waitForSelector('.member-mark-test'); // P3 起內部帳號是獨立分頁，名單底下是連結
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (shots && w === 390) await page.screenshot({ path: path.join(shots, 'p1-390.png'), fullPage: true });
    if (over > 0) throw Error('橫向溢出 ' + over + 'px');
    await ctx.close();
  });

  await browser.close(); server.close();
  console.log(`${results.filter(r => r === 'PASS').length}/${results.length} passed`);
})();
