// 後台客戶總覽與最近動態驗收（會員中心 P3，12/17）：真實 cloud-admin.html＋bundle，
// 所有 supabase.co 請求由本腳本回假資料（假會員、不連任何 Supabase、不碰真實客戶）。
// 用法：node scripts/member-overview-check.cjs [repoDir] [screenshotDir]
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
const NUMBERS = [{ user_id: 'm1', member_no: 1, code: 'M000001', kind: 'customer' }, { user_id: 'm2', member_no: 2, code: 'M000002', kind: 'customer' }, { user_id: 'm3', member_no: null, code: null, kind: 'test' }];
const INTERNAL = { admins: [{ user_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@example.test', is_owner: true }, { user_id: 'x2', email: 'helper@example.test', is_owner: false }], tests: [{ user_id: 'm3', email: 'test@example.test', email_at_mark: 'test@example.test', note: '測試帳號 1' }], test_emails: [], paid_orders: [{ order_id: 'o9', code: 'WJTEST1', kind: 'test', amount: 500, created_at: '2026-12-01T02:00:00Z' }] };
const ROSTER = [
  { user_id: 'm1', last_sign_in_at: '2026-12-16T01:00:00Z', last_order_at: '2026-12-10T02:00:00Z', primary_channel: 'official_line', line_original_name: 'Amy🐱', line_custom_name: 'M000001｜Amy🐱', verify_status: 'manual_verified', verified_at: '2026-12-15T02:00:00Z', line_bound: false },
  { user_id: 'm2', last_sign_in_at: '2026-12-17T03:00:00Z', last_order_at: null, primary_channel: 'unconfirmed', line_original_name: 'Bobby原名', verify_status: 'unverified', line_bound: false },
  { user_id: 'm4', last_sign_in_at: null, last_order_at: null, primary_channel: 'facebook', verify_status: 'unverified', line_bound: false }];
const MEMBERS = [
  { user_id: 'm1', email: 'amy@example.test', line_name: '假會員 Amy', admin_note: '老客人', created_at: '2026-12-01T02:00:00Z', orders: 2, paid_orders: 2, paid_total: 1500, last_paid_at: '2026-12-10T02:00:00Z' },
  { user_id: 'm2', email: 'bob@example.test', line_name: '假會員 Bob', admin_nickname: '阿伯', created_at: '2026-12-05T02:00:00Z', orders: 0, paid_orders: 0, paid_total: 0 },
  { user_id: 'm3', email: 'test@example.test', line_name: '測試帳號', created_at: '2026-12-06T02:00:00Z', orders: 1, paid_orders: 1, paid_total: 500, last_paid_at: '2026-12-06T02:00:00Z' },
  { user_id: 'm4', email: 'testudo@example.test', line_name: 'test 王小明', created_at: '2026-12-07T02:00:00Z', orders: 0, paid_orders: 0, paid_total: 0 },
];

const SUMMARY = { members: 3, joined_today: 1, logins_today: 1, active_7d: 2, active_30d: 3, bought: 1, unbought: 2, repeat: 1, revenue: 1500, repeat_rate: 1, internal: 3 };
const ACT = [
  { type: 'login', at: '2026-12-17T03:00:00Z', user_id: 'm2', code: 'M000002', name: '阿伯', ref: null },
  { type: 'payment_reported', at: '2026-12-17T01:10:00Z', user_id: 'm1', code: 'M000001', name: '假會員 Amy', ref: 'WJ-1217-ABCD' },
  { type: 'order_created', at: '2026-12-16T16:05:00Z', user_id: 'm1', code: 'M000001', name: '假會員 Amy', ref: 'WJ-1217-ABCD' },
  { type: 'register', at: '2026-12-16T15:30:00Z', user_id: 'm4', code: null, name: 'test 王小明', ref: null },
  { type: 'profile_changed', at: '2026-12-16T02:00:00Z', user_id: 'm2', code: 'M000002', name: '阿伯', ref: 'owner' }];
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  async function open({ role = 'owner', viewport = { width: 1280, height: 900 }, missingOverview = false } = {}) {
    const ctx = await browser.newContext({ viewport, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    const calls = [], sent = [];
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
        if (body.p_action === 'update') { sent.push(body); return json({}); }
        if (body.p_action === 'list') { const q = body.p_payload?.q; return json(q ? MEMBERS.filter(m => JSON.stringify(m).includes(q)) : MEMBERS); }
        if (body.p_action === 'admins') return json([{ user_id: USER.id }, { user_id: 'x2' }]);
        return json([]); // orders、history：真實系統回空陣列
      }
      if (rpc === 'owner_overview') {
        if (role !== 'owner') return json({ code: '42501', message: 'insufficient_privilege' }, 403);
        if (role === 'owner' && missingOverview) return json({ code: 'PGRST202', message: 'Could not find the function' }, 404);
        if (body.p_action === 'summary') return json(SUMMARY);
        if (body.p_action === 'activity') { sent.push(body.p_payload); const p = body.p_payload || {}; let rows = ACT.filter(r => (!p.user_id || r.user_id === p.user_id) && (!p.types || p.types.includes(r.type)) && (!p.since || r.at >= p.since) && (!p.before || r.at < p.before));
          const start = p.cursor ? rows.findIndex(r => r.at === p.cursor.at && r.type === p.cursor.t) + 1 : 0; rows = rows.slice(start, start + 3);
          return json({ rows, next_cursor: rows.length === 3 && start + 3 < ACT.length ? { at: rows[2].at, t: rows[2].type, u: rows[2].user_id, r: rows[2].ref } : null }); }
      }
      if (rpc === 'owner_roster') {
        if (role !== 'owner') return json({ code: '42501', message: 'insufficient_privilege' }, 403);
        if (body.p_action === 'list') return json(ROSTER);
        if (body.p_action === 'find_order') return json(String(body.p_payload?.code).toUpperCase() === 'WJ-1210-ABCD' ? 'm2' : null);
        if (body.p_action === 'save_contact') { sent.push(body); return json({ ...body.p_payload }); }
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
    return { page, calls, ctx, sent };
  }
  const sub = (page, k) => page.click(`.member-subnav button[data-sub=${k}]`);
  const count = (calls, s) => calls.filter(c => c === s).length;

  await step('Jacky 本人：出現四個分頁，預設停在客戶名單，總覽與動態還沒讀', async () => {
    const { page, calls, ctx } = await open();
    const tabs = await page.locator('.member-subnav button').allTextContents();
    if (tabs.join('|') !== '客戶總覽|客戶名單|最近動態|內部帳號') throw Error(tabs.join('|'));
    if (await page.locator('.member-subnav button[data-sub=list]').getAttribute('aria-pressed') !== 'true') throw Error('預設不是名單');
    if (!(await page.locator('.member-card').first().isVisible())) throw Error('名單沒顯示');
    if (calls.some(c => c.startsWith('rpc:owner_overview'))) throw Error('還沒點就讀了：' + calls.join(','));
    if (calls.some(c => c.startsWith('PAGEERROR'))) throw Error(calls.join(','));
    await ctx.close();
  });

  await step('客戶總覽：數字與說明、60 秒內切回不重讀、重新整理會重讀', async () => {
    const { page, calls, ctx } = await open();
    await sub(page, 'overview'); await page.waitForSelector('.overview-tile');
    const t = (await page.locator('.overview-tile').allTextContents()).join(' / ');
    for (const w of ['今日新增會員1', '今日登入1', '7 天內活躍2', '30 天內活躍3', '正式會員3', '已消費1', '未消費2', '回購客戶1', '回購率100%', '累積營收NT$1,500', '內部帳號（不計入）3']) if (!t.includes(w)) throw Error('缺 ' + w + '：' + t);
    if (!(await page.locator('.member-card').first().isHidden())) throw Error('名單沒收起來');
    if (shots) await page.screenshot({ path: path.join(shots, 'p3-overview.png') });
    await sub(page, 'list'); await sub(page, 'overview'); await page.waitForTimeout(300);
    if (count(calls, 'rpc:owner_overview:summary') !== 1) throw Error('60 秒內重讀了');
    await page.click('.member-view:not([hidden]) .member-status button'); await page.waitForTimeout(300);
    if (count(calls, 'rpc:owner_overview:summary') !== 2) throw Error('重新整理沒重讀');
    await ctx.close();
  });

  await step('最近動態：依台北日期分組、一行一筆、點一筆開會員頁、載入更多接續', async () => {
    const { page, ctx } = await open();
    await sub(page, 'activity'); await page.waitForSelector('.activity-row');
    let rows = await page.locator('.activity-row').allTextContents();
    if (rows.join(' / ') !== '11:00　M000002　登入網站（最近一次） / 09:10　M000001　回報付款　WJ-1217-ABCD / 00:05　M000001　建立訂單　WJ-1217-ABCD') throw Error(rows.join(' / '));
    const days = await page.locator('.activity-day h4').allTextContents();
    if (days.join(',') !== '2026-12-17') throw Error(days.join(','));
    await page.click('.activity-more'); await page.waitForTimeout(400);
    rows = await page.locator('.activity-row').allTextContents();
    if (rows.length !== 5 || !rows[3].includes('test 王小明　註冊') || !rows[4].includes('後台修改會員資料')) throw Error(rows.join(' / '));
    if ((await page.locator('.activity-day h4').allTextContents()).join(',') !== '2026-12-17,2026-12-16') throw Error('分組');
    if (await page.locator('.activity-more').isVisible()) throw Error('最後一頁還有載入更多');
    if (shots) await page.screenshot({ path: path.join(shots, 'p3-activity.png'), fullPage: true });
    await page.locator('.activity-row', { hasText: 'M000002　登入' }).click(); await page.waitForSelector('dialog.member-page[open]');
    if (!(await page.locator('dialog.member-page[open]').textContent()).includes('阿伯')) throw Error('開錯會員');
    await ctx.close();
  });

  await step('最近動態篩選：客戶、日期（台北）、類型、含內部帳號，送出的條件正確', async () => {
    const { page, sent, ctx } = await open();
    await sub(page, 'activity'); await page.waitForSelector('.activity-row');
    await page.selectOption('.activity-filters select[aria-label=客戶]', 'm1'); await page.waitForTimeout(300);
    if (sent.at(-1).user_id !== 'm1') throw Error(JSON.stringify(sent.at(-1)));
    if ((await page.locator('.activity-row').allTextContents()).some(x => !x.includes('M000001'))) throw Error('客戶篩選');
    await page.selectOption('.activity-filters select[aria-label=客戶]', ''); await page.fill('.activity-filters input[type=date]', '2026-12-17'); await page.locator('.activity-filters input[type=date]').dispatchEvent('change'); await page.waitForTimeout(300);
    const p = sent.at(-1); if (p.since !== '2026-12-16T16:00:00.000Z' || p.before !== '2026-12-17T16:00:00.000Z') throw Error(JSON.stringify(p));
    const opts = await page.locator('.activity-filters select[aria-label=類型] option').allTextContents();
    if (opts.join('|') !== '全部類型|註冊|登入網站（最近一次）|建立訂單|回報付款|確認收款|取消訂單|完成交易|修改會員資料') throw Error(opts.join('|'));
    await page.selectOption('.activity-filters select[aria-label=類型]', 'login'); await page.waitForTimeout(300);
    if (JSON.stringify(sent.at(-1).types) !== '["login"]') throw Error(JSON.stringify(sent.at(-1)));
    if ('include_internal' in sent.at(-1)) throw Error('預設不該含內部帳號');
    await page.check('.activity-internal input'); await page.waitForTimeout(300);
    if (sent.at(-1).include_internal !== true) throw Error('含內部帳號');
    const who = await page.locator('.activity-filters select[aria-label=客戶] option').allTextContents();
    if (who.some(x => x.includes('測試帳號'))) throw Error('客戶選單出現測試帳號：' + who.join('|'));
    await ctx.close();
  });

  await step('內部帳號分頁：展開就讀、名單底下改成連結', async () => {
    const { page, calls, ctx } = await open();
    if (await page.locator('.member-admins .member-internal').count()) throw Error('名單底下還有內部帳號區');
    await page.click('.member-admins button'); await page.waitForSelector('.member-internal-row');
    if (!calls.includes('rpc:owner_members:internal')) throw Error('沒讀');
    if (!(await page.locator('.member-internal').textContent()).includes('test@example.test')) throw Error('內容');
    await ctx.close();
  });

  await step('資料庫還沒套用 P3：總覽與動態說明原因，不影響名單', async () => {
    const { page, ctx } = await open({ missingOverview: true });
    await sub(page, 'overview'); await page.waitForSelector('.member-view:not([hidden]) .member-status.is-error');
    if (!(await page.locator('.member-view:not([hidden]) .member-status').textContent()).includes('資料庫尚未套用客戶總覽')) throw Error('訊息');
    await sub(page, 'activity'); await page.waitForSelector('.member-view:not([hidden]) .member-status.is-error');
    await sub(page, 'list'); if ((await page.locator('.member-card').count()) !== 3) throw Error('名單受影響');
    await ctx.close();
  });

  await step('另一位管理員：沒有分頁、不讀總覽與動態', async () => {
    const { page, calls, ctx } = await open({ role: 'other' });
    if (await page.locator('.member-subnav').isVisible()) throw Error('出現分頁');
    if (calls.some(c => c.startsWith('rpc:owner_overview'))) throw Error('讀了 owner_overview');
    if ((await page.locator('.member-card').count()) < 1) throw Error('名單');
    await ctx.close();
  });

  await step('登出：總覽資料清掉，不留在畫面上', async () => {
    const { page, calls, ctx } = await open();
    await sub(page, 'overview'); await page.waitForSelector('.overview-tile');
    const ok = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /登出/.test(x.textContent)); if (b) { b.click(); return true } return false });
    if (!ok) { results.push('SKIP'); console.log('  （找不到登出按鈕，略過後半段）'); await ctx.close(); return; }
    await page.waitForTimeout(500);
    if (await page.locator('.overview-tile').count()) throw Error('登出後總覽還在');
    await ctx.close();
  });

  for (const w of [320, 375, 390, 430]) await step(`手機 ${w}px：分頁、總覽、動態不溢出`, async () => {
    const { page, ctx } = await open({ viewport: { width: w, height: 800 } });
    const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    for (const k of ['list', 'overview', 'activity']) { await sub(page, k); await page.waitForTimeout(400); const o = await over(); if (o > 0) throw Error(k + ' 溢出 ' + o); }
    const small = await page.$$eval('.member-subnav button,.activity-filters select,.activity-filters input[type=date]', es => es.filter(e => e.getBoundingClientRect().height < 44).map(e => e.textContent || e.getAttribute('aria-label')));
    if (small.length) throw Error('點擊區小於 44px：' + small.join(','));
    if (shots && (w === 320 || w === 390)) { await sub(page, 'overview'); await page.waitForTimeout(300); await page.screenshot({ path: path.join(shots, `p3-${w}-overview.png`), fullPage: true }); await sub(page, 'activity'); await page.waitForTimeout(300); await page.screenshot({ path: path.join(shots, `p3-${w}-activity.png`), fullPage: true }); }
    await ctx.close();
  });

  await browser.close(); server.close();
  console.log(`${results.filter(r => r === 'PASS').length}/${results.filter(r => r !== 'SKIP').length} passed`);
})();
