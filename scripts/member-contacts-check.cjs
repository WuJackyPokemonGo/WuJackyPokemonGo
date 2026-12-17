// 後台聯絡管道與 LINE 對應驗收（會員中心 P2，12/17）：真實 cloud-admin.html＋bundle，
// 所有 supabase.co 請求由本腳本回假資料（假會員、不連任何 Supabase、不碰真實客戶）。
// 用法：node scripts/member-contacts-check.cjs [repoDir] [screenshotDir]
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

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  async function open({ role = 'owner', viewport = { width: 1280, height: 900 } } = {}) {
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
  const texts = page => page.locator('.member-card').allTextContents();
  const search = async (page, q) => { await page.fill('#memberSearch', q); await page.locator('#memberSearch').dispatchEvent('change'); await page.waitForTimeout(400); };

  await step('Jacky 本人：卡片顯示聯絡管道、核對狀態、最近登入；出現篩選與新排序', async () => {
    const { page, ctx } = await open();
    const t = await texts(page);
    if (!t.some(x => x.includes('Official LINE・已核對') && x.includes('最近登入 12/16'))) throw Error(t.join(' / '));
    if (!t.some(x => x.includes('test 王小明') && x.includes('Facebook・未核對・尚無登入紀錄'))) throw Error(t.join(' / '));
    if (await page.locator('.member-tools select[aria-label=篩選]').isHidden()) throw Error('沒有篩選');
    const opts = await page.locator('.member-tools select[aria-label=排序] option').allTextContents();
    for (const o of ['最近登入', '最近動作', '成交次數最多', '最近成交', '消費最多', '新註冊']) if (!opts.includes(o)) throw Error('缺排序 ' + o);
    if (shots) await page.screenshot({ path: path.join(shots, 'p2-list.png') });
    await ctx.close();
  });

  await step('篩選：已消費、未消費、回購、已確認 LINE、尚未確認聯絡管道', async () => {
    const { page, ctx } = await open();
    const want = { bought: ['Amy'], unbought: ['阿伯', 'test 王小明'], repeat: ['Amy'], line_verified: ['Amy'], unconfirmed: ['阿伯'], all: ['Amy', '阿伯', 'test 王小明'] };
    for (const [k, names] of Object.entries(want)) {
      await page.selectOption('.member-tools select[aria-label=篩選]', k); await page.waitForTimeout(150);
      const t = await texts(page);
      if (t.length !== names.length || !names.every(n => t.some(x => x.includes(n)))) throw Error(k + '：' + t.join(' / '));
    }
    await ctx.close();
  });

  await step('篩選＋排序＋搜尋：切到別頁超過 10 秒再回來（自動重讀）仍保留，結果一致', async () => {
    const { page, calls, ctx } = await open();
    await page.selectOption('.member-tools select[aria-label=篩選]', 'unbought');
    await page.selectOption('.member-tools select[aria-label=排序]', { label: '新註冊' });
    await search(page, '阿伯');
    const before = await texts(page), sortVal = await page.inputValue('.member-tools select[aria-label=排序]');
    if (before.length !== 1 || !before[0].includes('阿伯')) throw Error('切頁前：' + before.join(' / '));
    const n = calls.filter(c => c === 'rpc:admin_members:list').length;
    await page.click('#tabToday'); await page.waitForTimeout(10500);
    await page.click('#tabCustomers'); await page.waitForTimeout(800);
    if (calls.filter(c => c === 'rpc:admin_members:list').length <= n) throw Error('離開超過 10 秒回來沒有自動重讀');
    const f = await page.inputValue('.member-tools select[aria-label=篩選]'), so = await page.inputValue('.member-tools select[aria-label=排序]'), q = await page.inputValue('#memberSearch');
    if (f !== 'unbought' || so !== sortVal || q !== '阿伯') throw Error(`篩選=${f} 排序=${so} 搜尋=${q}`);
    const after = await texts(page);
    if (after.length !== 1 || !after[0].includes('阿伯')) throw Error('切頁後：' + after.join(' / '));
    await ctx.close();
  });

  await step('排序「最近登入」；訂單編號、LINE 原始名稱搜尋', async () => {
    const { page, calls, ctx } = await open();
    await page.selectOption('.member-tools select[aria-label=排序]', 'login'); await page.waitForTimeout(150);
    const t = await texts(page);
    if (!(t[0].includes('阿伯') && t[1].includes('Amy'))) throw Error(t.join(' / '));
    await search(page, 'wj-1210-abcd');
    const t2 = await texts(page);
    if (t2.length !== 1 || !t2[0].includes('阿伯')) throw Error('訂單編號：' + t2.join(' / '));
    if (!calls.includes('rpc:owner_roster:find_order')) throw Error('沒查訂單');
    await search(page, 'bobby原名');
    const t3 = await texts(page);
    if (t3.length !== 1 || !t3[0].includes('阿伯')) throw Error('LINE 原始名稱搜尋：' + t3.join(' / '));
    await search(page, 'WJ-0000-ZZZZ');
    if ((await texts(page)).length !== 0) throw Error('找不到的訂單應該 0 筆');
    await ctx.close();
  });

  await step('會員頁：聯絡管道表單、人工核對要自己勾、正式綁定顯示未綁定、儲存只送表單內容', async () => {
    const { page, sent, ctx } = await open();
    await page.locator('.member-card', { hasText: '阿伯' }).click(); await page.waitForSelector('.member-contact');
    const t = await page.locator('.member-contact').textContent();
    if (!t.includes('正式 LINE 帳號綁定：未綁定')) throw Error(t);
    if (await page.locator('.member-contact input[name=verified]').isChecked()) throw Error('預設不該已核對');
    if ((await page.locator('.member-contact input[name=line_custom_name]').getAttribute('placeholder')) !== 'M000002｜Bobby原名') throw Error('自訂名稱建議');
    await page.selectOption('.member-contact select[name=primary_channel]', 'official_line');
    await page.fill('.member-contact input[name=line_original_name]', '伯伯');
    if (shots) await page.screenshot({ path: path.join(shots, 'p2-contact.png'), fullPage: true });
    await page.click('.member-contact-form button[type=submit]'); await page.waitForTimeout(500);
    const p = sent.find(x => x.p_action === 'save_contact')?.p_payload;
    if (!p || p.primary_channel !== 'official_line' || p.line_original_name !== '伯伯' || 'verified' in p) throw Error(JSON.stringify(p));
    await ctx.close();
  });

  await step('客戶備註：產生格式文字、複製、加到最前面不覆蓋原備註', async () => {
    const { page, sent, ctx } = await open();
    await page.locator('.member-card', { hasText: 'Amy' }).click(); await page.waitForSelector('.member-contact');
    const pre = await page.locator('.member-note-preview').textContent();
    if (pre !== '✨ Contact via Official LINE ✨\nLINE：Amy🐱') throw Error('備註要寫 LINE 原始名稱、不含編號：' + JSON.stringify(pre));
    await page.click('text=複製備註文字');
    if (await page.evaluate(() => navigator.clipboard.readText()) !== pre) throw Error('複製');
    await page.click('text=複製 LINE 自訂名稱');
    if (await page.evaluate(() => navigator.clipboard.readText()) !== 'M000001｜Amy🐱') throw Error('LINE 名稱');
    const hint = await page.locator('.member-contact-form').textContent();
    if (!hint.includes('官方 LINE 標籤只用一個：「已註冊會員」')) throw Error('標籤說明：' + hint);
    if (await page.locator('.member-contact button', { hasText: '標籤' }).count() !== 1) throw Error('只能有一個標籤按鈕');
    await page.click('text=複製標籤「已註冊會員」');
    if (await page.evaluate(() => navigator.clipboard.readText()) !== '已註冊會員') throw Error('標籤');
    await page.click('text=加到備註最前面（不覆蓋）'); await page.waitForTimeout(500);
    const u = sent.find(x => x.p_action === 'update')?.p_payload;
    if (!u || u.admin_note !== pre + '\n老客人') throw Error(JSON.stringify(u));
    await ctx.close();
  });

  await step('另一位管理員：沒有篩選、沒有聯絡管道區、卡片沒有登入與核對資訊', async () => {
    const { page, calls, ctx } = await open({ role: 'other' });
    if (await page.locator('.member-tools select[aria-label=篩選]').isVisible()) throw Error('出現篩選');
    if ((await texts(page)).some(x => /最近登入|已核對|Official LINE/.test(x))) throw Error('卡片出現內部資訊');
    await page.locator('.member-card').first().click(); await page.waitForSelector('dialog.member-page[open]');
    if (await page.locator('.member-contact').count()) throw Error('出現聯絡管道區');
    if (calls.includes('rpc:owner_roster:list')) throw Error('非 owner 還去讀 owner_roster');
    await ctx.close();
  });

  for (const w of [320, 375, 390, 430]) await step(`手機 ${w}px：名單與會員頁聯絡區不溢出`, async () => {
    const { page, ctx } = await open({ viewport: { width: w, height: 800 } });
    let over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 0) throw Error('名單溢出 ' + over);
    await page.locator('.member-card', { hasText: 'Amy' }).click(); await page.waitForSelector('.member-contact');
    over = await page.evaluate(() => { const d = document.querySelector('dialog.member-page'); return d.scrollWidth - d.clientWidth; });
    if (shots && w === 390) await page.screenshot({ path: path.join(shots, 'p2-390-contact.png'), fullPage: true });
    if (over > 0) throw Error('會員頁溢出 ' + over);
    await ctx.close();
  });

  await browser.close(); server.close();
  console.log(`${results.filter(r => r === 'PASS').length}/${results.length} passed`);
})();
