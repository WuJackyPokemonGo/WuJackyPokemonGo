// 後台會員搜尋：回應慢時快速換搜尋字，不能顯示或點到上一位會員。真實 cloud-admin.html＋bundle，全部假資料、不連外。
// 用法：node scripts/member-search-race-check.cjs [repoDir]
const path = require('path'), http = require('http'), fs = require('fs');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2] || '.');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((q, r) => fs.readFile(path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)), (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(new URL(q.url, 'http://x').pathname)] || 'application/octet-stream' }); r.end(e ? '' : b); }));
const USER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', aud: 'authenticated', role: 'authenticated', email: 'owner@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp: 4102444800 })}.c2ln`, refresh_token: 'fake', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user: USER };
const MEMBERS = [['m1', 'Amy'], ['m2', 'Bob']].map(([user_id, n]) => ({ user_id, email: n.toLowerCase() + '@example.test', line_name: '假會員 ' + n, created_at: '2026-12-01T02:00:00Z', orders: 1, paid_orders: 0, paid_total: 0 }));
const ORDERS = { 'WJ-1210-ABCD': 'm2', 'WJ-1210-BCDE': 'm1' }, A = 'WJ-1210-ABCD', B = 'WJ-1210-BCDE';
const results = [], step = async (name, fn) => { try { await fn(); results.push(1); console.log('PASS', name); } catch (e) { results.push(0); console.log('FAIL', name, '-', e.message.split('\n')[0]); } };
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch(), base = `http://127.0.0.1:${server.address().port}`;
  async function open({ owner = true } = {}) {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(), slow = {}, fail = new Set(), log = [];
    await page.addInitScript(s => { localStorage.setItem('wj_admin_auth', s); localStorage.setItem('wj_admin_remember', 'true'); }, JSON.stringify(SESSION));
    await page.route(u => !u.href.startsWith(base), async route => {
      const url = new URL(route.request().url()), rpc = /\/rpc\/([a-z_]+)/.exec(url.pathname)?.[1]; let body = {}; try { body = JSON.parse(route.request().postData() || '{}'); } catch {}
      const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) }).catch(() => {}), key = body.p_payload?.code || body.p_payload?.q || '', act = body.p_action;
      if (!url.hostname.endsWith('supabase.co')) return route.abort();
      if (key) { log.push(rpc + ':' + key); if (slow[key]) await new Promise(r => setTimeout(r, slow[key])); if (fail.has(key)) return json({ code: 'XX000', message: 'fake' }, 500); }
      if (url.pathname === '/auth/v1/user') return json(USER);
      if (rpc === 'store_admin_status') return json(true);
      if (rpc === 'admin_members') return json(act === 'list' ? MEMBERS.filter(m => !key || m.line_name.includes(key)) : []);
      if (rpc?.startsWith('owner_') && !owner) return json({ code: '42501', message: 'insufficient_privilege' }, 403);
      if (rpc === 'owner_members') return json({ rows: MEMBERS.map((m, i) => ({ user_id: m.user_id, code: 'M00000' + (i + 1), kind: 'customer' })) });
      if (rpc === 'owner_roster') return json(act === 'find_order' ? ORDERS[key] ?? null : []);
      return json(rpc ? null : []);
    });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + '/cloud-admin.html'); await page.waitForFunction(() => document.getElementById('todayWorkspace')?.hidden === false && !document.getElementById('tabCustomers').disabled);
    await page.click('#tabCustomers'); await page.waitForFunction(() => document.querySelectorAll('.member-card').length === 2);
    const box = page.locator('#memberSearch');
    return { page, slow, fail, log, errors, box, search: async q => { await box.fill(q); await box.press('Enter'); }, names: () => page.locator('.member-card-name').allTextContents(), done: async () => { if (errors.length) throw Error(errors[0]); await page.context().close(); } };
  }
  const only = async (t, who) => { const n = await t.names(); if (n.length !== 1 || !n[0].includes(who)) throw Error(`應只有 ${who}，實際 ${JSON.stringify(n)}`); };
  const none = async (t, when) => { const n = await t.names(); if (n.length) throw Error(`${when}還看得到 ${JSON.stringify(n)}`); };

  await step('查 A 還沒回來就改查 B：全程看不到 A 的會員，最後是 B', async () => {
    const t = await open(); t.slow[A] = 1500; await t.search(A); await t.page.waitForTimeout(200); await none(t, '查詢中');
    await t.search(B); for (let i = 0; i < 25; i++) { const n = await t.names(); if (n.some(x => x.includes('Bob'))) throw Error('出現上一位會員'); await t.page.waitForTimeout(100); }
    await only(t, 'Amy'); await t.page.click('.member-card'); await t.page.waitForSelector('dialog.member-page'); if (!/Amy/.test(await t.page.locator('dialog.member-page h2').textContent())) throw Error('開錯會員'); await t.done();
  });
  await step('兩次都慢、後查的先回來：晚到的舊結果不會蓋掉新的', async () => {
    const t = await open(); t.slow[A] = 1800; t.slow[B] = 300; await t.search(A); await t.page.waitForTimeout(100); await t.search(B); await t.page.waitForSelector('.member-card'); await only(t, 'Amy'); await t.page.waitForTimeout(2000); await only(t, 'Amy'); await t.done();
  });
  await step('查 A 的途中只打了 B、還沒送出：A 回來也不顯示，提示按 Enter', async () => {
    const t = await open(); t.slow[A] = 800; await t.search(A); await t.box.fill(B); await t.page.waitForTimeout(1300); await none(t, '搜尋框是 B 時'); if (!/按 Enter 查詢/.test(await t.page.locator('.member-waiting').textContent())) throw Error('沒有提示');
    await t.box.press('Enter'); await t.page.waitForSelector('.member-card'); await only(t, 'Amy'); await t.done();
  });
  await step('結果出來後改搜尋字：舊會員立刻收起；改回原字就恢復，不重查', async () => {
    const t = await open(); await t.search(A); await t.page.waitForSelector('.member-card'); await only(t, 'Bob'); const n = t.log.length; await t.box.fill(B); await none(t, '改字後'); await t.box.fill(A); await only(t, 'Bob'); if (t.log.length !== n) throw Error('多查了'); await t.done();
  });
  await step('新的查詢失敗：不顯示上一位會員，按重試就恢復', async () => {
    const t = await open(); await t.search(A); await t.page.waitForSelector('.member-card'); t.fail.add(B); await t.search(B); await t.page.waitForSelector('.member-status.is-error'); await none(t, '失敗後'); t.fail.clear(); await t.page.click('.member-status button'); await t.page.waitForSelector('.member-card'); await only(t, 'Amy'); await t.done();
  });
  await step('舊的查詢失敗得比較晚：不影響新的結果', async () => {
    const t = await open(); t.slow[A] = 900; t.fail.add(A); await t.search(A); await t.page.waitForTimeout(100); await t.search(B); await t.page.waitForSelector('.member-card'); await t.page.waitForTimeout(1200); await only(t, 'Amy'); if (await t.page.locator('.member-status.is-error').count()) throw Error('顯示了舊的錯誤'); await t.done();
  });
  await step('名字搜尋：本人在手上的名單直接找；其他管理員問資料庫，一樣不會顯示舊結果', async () => {
    const t = await open(); await t.box.fill('Bob'); await only(t, 'Bob'); await t.done();
    const u = await open({ owner: false }); u.slow.Bob = 1000; await u.search('Bob'); await u.page.waitForTimeout(100); await none(u, '查詢中'); await u.search('Amy'); await u.page.waitForSelector('.member-card'); await only(u, 'Amy'); await u.page.waitForTimeout(1300); await only(u, 'Amy'); await u.done();
  });
  await browser.close(); server.close(); console.log(`${results.filter(Boolean).length}/${results.length} passed`); process.exit(results.every(Boolean) ? 0 : 1);
})();
