// Admin self-checkout module, driven in a real browser against the real review SQL on a local
// PGlite database (fake data only). The page loads checkout-admin-ui.mjs with a small client whose
// rpc(), functions.invoke() and storage calls go to this harness; nothing reaches Supabase.
//
// Usage: node scripts/checkout-admin-acceptance.cjs [screenshotDir]
const http = require('http'), fs = require('fs'), path = require('path'), {pathToFileURL} = require('url');
const {chromium} = require('playwright');
const assert = require('assert/strict');
const root = path.resolve(__dirname, '..'), shots = process.argv[2] || null;
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const results = [];
let discountsOn = false; // 折扣 SQL 套用後才打開
const step = async (name, fn) => { try { await fn(); results.push(['PASS', name]); console.log('PASS', name); } catch (e) { results.push(['FAIL', name]); console.log('FAIL', name, '-', e.message.split('\n').slice(0, 12).join(' | ').slice(0, 900)); } };

(async () => {
  const {PGlite} = await import('@electric-sql/pglite');
  const {createMembersHandler} = await import(pathToFileURL(path.join(root, 'supabase/functions/members/worker.mjs')).href);
  const db = new PGlite();
  await db.exec(fs.readFileSync(path.join(root, 'tests/checkout-fixture.sql'), 'utf8'));
  await db.exec(fs.readFileSync(path.join(root, 'supabase/review/self-checkout.sql'), 'utf8'));
  // 確認收款要用的收款表和金額同步函式，取自 repo 裡測試專案與正式版的 SQL。
  const piece = (file, from, to) => { const t = fs.readFileSync(path.join(root, file), 'utf8'), i = t.indexOf(from); assert.ok(i >= 0, from); return t.slice(i, t.indexOf(to, i) + to.length); };
  await db.exec('alter table orders add column if not exists received_at timestamptz; alter table orders add column if not exists refund_recorded_at timestamptz; alter table orders add column if not exists payment_reference_private text; alter table orders add column if not exists refund_reference_private text; alter table orders add column if not exists fee_twd int default 0; alter table orders add column if not exists fulfilled_by uuid');
  await db.exec(piece('supabase/review/staging-admin-orders.sql', 'create table public.order_payments', ');'));
  await db.exec(piece('supabase/production/finance.sql', 'create or replace function private.sync_order_money', '$$;'));
  const q = async (s, a = []) => (await db.query(s, a)).rows;
  await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`);
  const admin = async (fn, action, payload = {}) => (await q(`select private.${fn}($1,$2::jsonb) data`, [action, JSON.stringify(payload)]))[0].data;
  const api = async (action, payload, secret) => (await q('select private.self_checkout($1,$2::jsonb,$3) data', [action, JSON.stringify(payload), secret]))[0].data;

  // Fake data: one product, settings with a fake bank, a member, and orders in each state.
  const pid = '77777777-7777-4777-8777-777777777777';
  await q("insert into products(id,sku,name_zh) values($1,'ADM','後台測試商品')", [pid]); await q('insert into inventory_balances values($1,50,now())', [pid]); await q('insert into inventory_valuations values($1,10)', [pid]);
  let s = await admin('admin_checkout', 'settings');
  await admin('admin_checkout', 'save_settings', {version: s.version, config: {...s.config, allow_guest_checkout: true, payment_methods: {...s.config.payment_methods, bank: {bank_name: '測試銀行（假資料）', bank_code: '000', bank_account: '0000012345', account_name: '測試戶名（假資料）'}}, turnstile_site_key: 'local_test_site_key'}});
  s = await admin('admin_checkout', 'settings'); await admin('admin_checkout', 'save_settings', {version: s.version, config: {...s.config, enabled: true}});
  const [{id: memberId}] = await q("insert into auth.users(email,raw_user_meta_data) values('member@example.com',$1) returning id", [JSON.stringify({wj_member: 'true', line_id: 'member-line', line_name: '會員甲'})]);
  const order = (name, member) => ({request_id: crypto.randomUUID(), line_id: 'id-' + name, line_name: name, email: name + '@example.com', fb_name: '', note: '', payment_method: 'bank', accepted_terms: true, terms_version: '2026-12-01', items: [{id: pid, qty: 1, expected_price: 80}], ...(member ? {member_user_id: member} : {})});
  const reported = await api('create', order('回報客人'), 'a'.repeat(64)), waiting = await api('create', order('待付客人'), 'b'.repeat(64)), mine = await api('create', order('會員甲', memberId), 'c'.repeat(64));
  const proofPath = reported.id + '/' + crypto.randomUUID() + '.jpg';
  await q("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)", [proofPath]);
  await api('report', {id: reported.id, report: {amount: 80, last_five: '12345', paid_at: new Date().toISOString(), proofs: [proofPath]}}, 'a'.repeat(64));

  const fakeAuth = new Map([['admin.tok.en', ADMIN]]);
  const passwords = new Map();
  const members = createMembersHandler({origins: ['http://x'], client: {
    auth: {getUser: async t => fakeAuth.has(t) ? {data: {user: {id: fakeAuth.get(t)}}, error: null} : {data: null, error: {}}, admin: {mfa: {listFactors: async () => ({data: {factors: []}, error: null})}, updateUserById: async (id, {password}) => { passwords.set(id, password); return {error: null}; }}},
    rpc: async (n, a) => { try { return {data: (await q('select private.member_password_mark($1,$2,$3) data', [a.p_action, a.p_actor, a.p_user]))[0].data}; } catch (e) { return {error: {code: e.code}}; } }}});
  const styles = fs.readFileSync(path.join(root, 'admin.html'), 'utf8').match(/<style>[\s\S]*?<\/style>/)[0];
  const harness = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${styles}</head><body>
<p id="note"></p><section id="ordersWorkspace" class="card"><h2>訂單管理</h2></section><section id="customersWorkspace" class="card"><h2>客人名單</h2></section><section id="settingsWorkspace" class="card"><h2>費率與排程</h2></section>
<dialog id="orderDetailDialog"><div id="detailBody"></div><div id="detailActions"></div><button onclick="this.closest('dialog').close()">關閉</button></dialog>
<script type="module">
import {initCheckoutAdminUI} from '/checkout-admin-ui.mjs';
const post=async(url,body)=>{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return r.json()};
// 只重現後台用到的三種 orders／圖片查詢；條件字串原樣送到本機伺服器核對。
const from=t=>{const q={t};const b=new Proxy({},{get:(_,k)=>k==='then'?(ok,no)=>post('/table',q).then(ok,no):(...a)=>{if(k==='or')q.or=a[0];if(k==='in')q.ids=a[1];return b}});return b};
const client={from,rpc:async(fn,a)=>post('/rpc',{fn,action:a.p_action,payload:a.p_payload}),
 functions:{invoke:async(name,{body})=>post('/fn/'+name,body)},
 storage:{from:b=>({getPublicUrl:p=>({data:{publicUrl:'/signed?path='+p}}),createSignedUrl:async(p,ttl)=>({data:{signedUrl:'/signed?path='+encodeURIComponent(p)+'&ttl='+ttl},error:null})})}};
let busy=false;const run=async fn=>{if(busy)return;busy=true;try{await fn()}catch(e){document.getElementById('note').textContent='錯誤：'+(e.message||e.code)}finally{busy=false}};
const notify=m=>document.getElementById('note').textContent=m;
let ui;
async function openOrder(id){const o=await post('/order',{id});const body=document.getElementById('detailBody'),actions=document.getElementById('detailActions');body.replaceChildren();actions.replaceChildren();document.getElementById('orderDetailDialog').showModal();await ui.extendOrder(o,body,actions)}
ui=initCheckoutAdminUI({client,run,notify,openOrder});window.ready=true;
</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const server = http.createServer(async (req, res) => {
    const send = (code, body, type = 'application/json') => { res.writeHead(code, {'content-type': type}); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
    const body = await new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => r(d ? JSON.parse(d) : {})); });
    try {
      if (req.url === '/harness.html') return send(200, harness, 'text/html');
      if (req.url === '/rpc') { if (!['admin_checkout', 'admin_members', ...(discountsOn ? ['admin_discounts'] : [])].includes(body.fn)) return send(200, {data: null, error: {code: 'PGRST202'}}); try { return send(200, {data: await admin(body.fn, body.action, body.payload), error: null}); } catch (e) { return send(200, {data: null, error: {code: e.code, message: e.message}}); } }
      if (req.url === '/fn/members') { const r = await members(new Request('http://x/members', {method: 'POST', headers: {origin: 'http://x', authorization: 'Bearer admin.tok.en'}, body: JSON.stringify(body)})); const j = await r.json(); return send(200, r.ok ? {data: j, error: null} : {data: null, error: {message: j.error}}); }
      if (req.url === '/table') {
        if (body.t === 'product_images') return send(200, {data: [], error: null});
        assert.equal(body.t, 'orders'); if (body.ids) return send(200, {data: await q('select id,customer_note from orders where id=any($1)', [body.ids]), error: null});
        assert.equal(body.or, 'status.in.(paid_awaiting_purchase,ordered_from_supplier,arrived_for_check,refund_pending),and(status.in.(pending_review,awaiting_payment),received_amount_twd.gt.0)');
        return send(200, {data: await q("select * from orders where status in('paid_awaiting_purchase','ordered_from_supplier','arrived_for_check','refund_pending') or (status in('pending_review','awaiting_payment') and received_amount_twd>0)"), error: null}); }
      if (req.url === '/order') { const [{o}] = await q('select to_jsonb(x) o from orders x where id=$1', [body.id]); // 保留微秒，和正式 API 一樣，版本比對才會相同
        o.order_items = await q('select * from order_items where order_id=$1', [body.id]); return send(200, o); }
      if (req.url.startsWith('/signed')) return send(200, png, 'image/png');
      const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
      if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(404, '');
      return send(200, fs.readFileSync(file), file.endsWith('.mjs') ? 'text/javascript' : 'application/octet-stream');
    } catch (e) { send(500, {error: e.message}); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const actx = await browser.newContext({viewport: {width: 375, height: 900}, locale: 'zh-TW', timezoneId: 'Asia/Taipei'}); const page = await actx.newPage(); page.setDefaultTimeout(8000);
  page.on('dialog', d => d.accept());
  await actx.grantPermissions(['clipboard-read', 'clipboard-write'], {origin: base}); await page.goto(base + '/harness.html'); await page.waitForFunction(() => window.ready);
  // 會員、條款、8591 明細收在「更多資料」裡，先展開再讀。
  const openDetail = async () => { await page.waitForSelector('#orderDetailDialog[open] .order-focus'); await page.waitForTimeout(200); await page.click('#orderDetailDialog .order-more > summary'); await page.waitForSelector('#orderDetailDialog .checkout-detail'); };
  const noOverflow = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'horizontal scroll');

  await step('A1 設定：讀取、開啟前檢查清單、儲存付款方式與開關', async () => {
    await page.click('text=讀取自助下單設定'); await page.waitForSelector('fieldset[data-method=bank]');
    assert.equal(await page.inputValue('fieldset[data-method=bank] [name=bank_account]'), '0000012345');
    assert.match(await page.innerText('.notice'), /可以開啟/);
    assert.equal(await page.inputValue('fieldset[data-method=linepay] [name=linepay_id]'), 'pkft4567', 'default collector LINE ID');
    assert.equal(await page.inputValue('fieldset[data-method=linepay] [name=linepay_name]'), '威', 'default collector name');
    assert.equal((await api('config', {}, null)).linepay.linepay_id, 'pkft4567');
    await page.fill('fieldset[data-method=linepay] [name=linepay_id]', 'fake.collector'); await page.fill('fieldset[data-method=linepay] [name=linepay_name]', '測試代收人');
    assert.equal(await page.inputValue('fieldset[data-method=p8591] [name=fee_percent]'), '6', 'default 8591 fee 6%'); assert.equal(await page.inputValue('fieldset[data-method=p8591] [name=min_fee]'), '6', 'default minimum NT$ 6');
    await page.check('fieldset[data-method=p8591] [name=enabled]');
    await page.check('[name=discord_notify]'); await page.click('text=儲存已核對設定'); await page.waitForFunction(() => /已儲存|錯誤/.test(document.getElementById('note').textContent)); assert.match(await page.innerText('#note'), /已儲存/);
    const saved = (await admin('admin_checkout', 'settings')).config; assert.deepEqual(saved.payment_methods.linepay, {linepay_id: 'fake.collector', linepay_name: '測試代收人'}); assert.equal(saved.payment_methods.p8591.enabled, true); assert.equal(saved.payment_methods.p8591.fee_percent, 6); assert.equal(saved.payment_methods.p8591.min_fee, 6); assert.equal(saved.discord_notify, true);
    assert.deepEqual((await api('config', {}, null)).linepay, {linepay_id: 'fake.collector', linepay_name: '測試代收人'}, 'buyers see the new collector');
    await noOverflow(); if (shots) await page.screenshot({path: path.join(shots, 'A1-settings-375.png'), fullPage: true});
  });
  await step('A2 檢查清單：付款資料全清空時顯示不能開啟', async () => {
    for (const k of ['bank_name', 'bank_code', 'bank_account', 'account_name']) await page.fill(`fieldset[data-method=bank] [name=${k}]`, '');
    await page.fill('fieldset[data-method=linepay] [name=linepay_id]', ''); await page.uncheck('fieldset[data-method=p8591] [name=enabled]');
    assert.match(await page.innerText('.notice'), /還不能開啟/); assert.match(await page.innerText('.notice'), /✗ 至少一種付款方式/);
    await page.click('text=讀取自助下單設定');
  });
  await step('A3 訂單列表：已回報待核款醒目顯示數量、可用小寫 WJ 編號搜尋', async () => {
    await page.click('text=讀取自助訂單'); await page.waitForSelector('.checkout-row');
    const tab = page.locator('.checkout-panel .actions button', {hasText: '付款待確認'}); assert.match(await tab.innerText(), /（1）/); assert.match(await tab.getAttribute('class'), /attention/);
    assert.match(await page.innerText('.checkout-panel'), new RegExp(reported.code));
    await page.click('.checkout-panel .actions button:has-text("全部自助訂單")'); await page.waitForTimeout(200);
    await page.fill('.checkout-panel input[type=search]', waiting.code.toLowerCase()); await page.press('.checkout-panel input[type=search]', 'Enter'); await page.waitForTimeout(300);
    const rows = await page.$$eval('.checkout-panel .checkout-row strong', r => r.map(x => x.textContent)); assert.deepEqual(rows, [waiting.code]);
    await noOverflow(); if (shots) await page.screenshot({path: path.join(shots, 'A3-orders-375.png'), fullPage: true});
  });
  await step('A4 訂單詳情：聯絡資料、付款方式、回報、截圖（5 分鐘連結）、同意條款時間', async () => {
    await page.fill('.checkout-panel input[type=search]', reported.code); await page.press('.checkout-panel input[type=search]', 'Enter'); await page.waitForTimeout(300);
    await page.click('.checkout-panel .checkout-row button'); await openDetail();
    const t = await page.innerText('#orderDetailDialog');
    for (const re of [/LINE ID\s*id-回報客人/, /Email\s*回報客人@example\.com/, /轉帳／匯款/, /客人回報\s*NT\$ 80/, /帳號末五碼\s*12345/, /同意條款\s*版本 2026-12-01，\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}（台灣時間）/]) assert.match(t, re);
    const src = await page.getAttribute('.proof-thumbs img', 'src'); assert.match(src, /ttl=300/); assert.match(src, new RegExp(reported.id));
    assert.match(t, /✅ 確認收款 NT\$ 80/);
    if (shots) await page.screenshot({path: path.join(shots, 'A4-detail-375.png'), fullPage: true});
    await page.click('#orderDetailDialog >> text=關閉');
  });
  await step('A5 會員：列表沒有密碼、查看會員訂單、重設臨時密碼只顯示一次', async () => {
    await page.click('.members-panel button:has-text("重新整理")'); await page.waitForSelector('.member-card');
    const t = await page.innerText('.members-panel'); assert.match(t, /會員甲/); assert.doesNotMatch(t, /密碼：|password/i);
    await page.click('.member-card'); await page.waitForSelector(`dialog.member-page button:has-text("${mine.code}")`); assert.match(await page.innerText('dialog.member-page'), /member@example\.com[\s\S]*member-line/);
    await page.click('dialog.member-page button:has-text("重設臨時密碼")'); await page.waitForSelector('dialog.temp-password[open]');
    const shown = await page.innerText('dialog.temp-password code'); assert.equal(shown.length, 14); assert.equal(passwords.get(memberId), shown, 'the shown password is what Auth received');
    assert.equal((await q('select must_change_password m from customer_accounts where user_id=$1', [memberId]))[0].m, true);
    assert.equal(JSON.stringify(await q('select * from audit_logs')).includes(shown), false, 'not stored');
    if (shots) await page.screenshot({path: path.join(shots, 'A5-temp-password-375.png')});
    await page.click('dialog.temp-password >> text=關閉'); assert.equal(await page.$('dialog.temp-password'), null, 'removed from the page');
    assert.equal((await page.content()).includes(shown), false, 'gone after closing');
    await page.click('.member-card'); await page.waitForSelector('dialog.member-page'); assert.match(await page.innerText('dialog.member-page'), /待客人改成新密碼/); await page.click('dialog.member-page >> text=關閉');
  });
  await step('A7 8591：待開賣場醒目、詳情有會員編號；按「已開專屬賣場」開始 24 小時並跳出可複製的 LINE 訊息；客人同步看到', async () => {
    const o8 = await api('create', {...order('八五九一客人'), payment_method: 'p8591', p8591_member: '7654321'}, 'd'.repeat(64));
    await page.fill('.checkout-panel input[type=search]', ''); await page.press('.checkout-panel input[type=search]', 'Enter'); await page.waitForTimeout(300);
    const tab = page.locator('.checkout-panel .actions button', {hasText: '待開賣場'}); assert.match(await tab.innerText(), /（1）/); assert.match(await tab.getAttribute('class'), /attention/);
    await tab.click(); await page.waitForTimeout(300);
    const row = await page.innerText('.checkout-panel .checkout-row'); assert.match(row, /8591 No\. 7654321/); assert.match(row, /待開 8591 台灣區賣場/); assert.match(row, /請於 \d{2}\/\d{2} \d{2}:\d{2} 前開立/);
    await page.click('.checkout-panel .checkout-row button'); await openDetail();
    const t = await page.innerText('#orderDetailDialog'); assert.match(t, /8591 會員編號\s*7654321/); assert.match(t, /待開 8591 台灣區賣場/); assert.match(t, /8591 開賣場金額\s*NT\$ 86/);
    assert.match(t, /商品小計\s*NT\$ 80\s*8591 手續費（6%，最低 6 元，買家負擔）\s*NT\$ 6/, 'amount lines'); assert.doesNotMatch(t, /編號位數異常/, '7 digits are normal');
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150); await noOverflow();
      const narrow = await page.$$eval('#orderDetailDialog .checkout-detail dd', ds => ds.filter(d => d.getBoundingClientRect().width < 110).map(d => d.textContent.slice(0, 12))); assert.deepEqual(narrow, [], width + 'px: values squeezed');
      if (shots) await page.screenshot({path: path.join(shots, `A7-8591-detail-${width}.png`)}); }
    await page.click('#orderDetailDialog button:has-text("已開專屬賣場")'); await page.waitForSelector('dialog.line-message[open]');
    const until = (await api('lookup', {id: o8.id}, 'd'.repeat(64))).p8591.store_until; assert.ok(Math.abs(new Date(until) - Date.now() - 24 * 3600e3) < 60e3, '24-hour hold');
    assert.match(await page.innerText('dialog.line-message .line-amount'), /^8591 開立金額：NT\$ 86（商品小計 NT\$ 80＋8591 手續費 NT\$ 6）$/);
    const msg = await page.innerText('dialog.line-message'); assert.match(msg, new RegExp(`您好，您的訂單 ${o8.code} 已在 8591 台灣區開立專屬賣場，應付金額 NT\\$ 86（商品小計 NT\\$ 80＋8591 手續費 NT\\$ 6），請於 \\d{2}/\\d{2} \\d{2}:\\d{2} 前完成購買，謝謝！`)); assert.match(msg, new RegExp(`Hello, your order ${o8.code} now has a private listing on (?:the )?8591`));
    await page.click('dialog.line-message button:has-text("複製中文訊息")'); assert.match(await page.evaluate(() => navigator.clipboard.readText()), new RegExp('^您好，您的訂單 ' + o8.code));
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150); if (shots) await page.screenshot({path: path.join(shots, `A7-8591-line-message-${width}.png`)}); }
    await page.click('dialog.line-message >> text=關閉'); assert.match(await page.innerText('#orderDetailDialog'), /已開 8591 台灣區賣場/);
    await page.click('#orderDetailDialog >> text=關閉'); await page.setViewportSize({width: 375, height: 900});
  });
  await step('A8 8591 編號位數異常（5 位數）：清單與詳情都標示「編號位數異常，請核對」', async () => {
    const odd = await api('create', {...order('位數客人'), payment_method: 'p8591', p8591_member: '12345'}, 'e'.repeat(64));
    await page.fill('.checkout-panel input[type=search]', odd.code); await page.press('.checkout-panel input[type=search]', 'Enter'); await page.waitForTimeout(300);
    assert.match(await page.innerText('.checkout-panel .checkout-row'), /8591 No\. 12345（位數異常）/);
    await page.click('.checkout-panel .checkout-row button'); await openDetail();
    assert.match(await page.innerText('#orderDetailDialog .digits-warning'), /^編號位數異常，請核對：No\. 12345 是 5 位數/);
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150); await noOverflow(); if (shots) await page.screenshot({path: path.join(shots, `A8-8591-digits-${width}.png`)}); }
    await page.click('#orderDetailDialog >> text=關閉'); await page.setViewportSize({width: 375, height: 900});
  });
  await step('A9 備註、確認收款、完成交付：畫面操作對真正的 SQL，金額、狀態、庫存都正確', async () => {
    const o = await api('create', {...order('備註客人'), note: '晚上八點後再聯絡 <b>謝謝</b>'}, 'f'.repeat(64)), stock = async () => (await q('select quantity_on_hand n from inventory_balances where product_id=$1', [pid]))[0].n, before = await stock();
    const row = async () => (await q('select status,received_amount_twd r from orders where id=$1', [o.id]))[0];
    await page.click('.checkout-panel .actions button:has-text("全部自助訂單")'); await page.waitForTimeout(300);
    await page.fill('.checkout-panel input[type=search]', o.code); await page.press('.checkout-panel input[type=search]', 'Enter'); await page.waitForTimeout(300);
    assert.match(await page.innerText('.checkout-panel .checkout-row .row-note'), /備註：晚上八點後再聯絡 <b>謝謝<\/b>/);
    await page.click('.checkout-panel .checkout-row button'); await openDetail(); assert.equal(await page.innerText('#orderDetailDialog .note-text'), '晚上八點後再聯絡 <b>謝謝</b>');
    await page.click('#orderDetailDialog button:has-text("確認收款 NT$ 80")'); assert.match(await page.innerText('.pay-dialog .note-text'), /晚上八點後/); await page.click('.pay-dialog >> button:text-is("確認收款")');
    await page.waitForSelector('#orderDetailDialog button:has-text("完成交付並扣庫存")'); assert.deepEqual(await row(), {status: 'arrived_for_check', r: 80}); assert.equal(await stock(), before);
    await page.click('#orderDetailDialog button:has-text("完成交付並扣庫存")'); await page.waitForFunction(() => /已完成/.test(document.querySelector('#orderDetailDialog .order-focus')?.textContent || '')); assert.equal((await row()).status, 'completed'); assert.equal(await stock(), before - 1);
    await page.click('#orderDetailDialog >> text=關閉');
  });
  await step('A6 桌機 1280px：無橫向捲動', async () => { await page.setViewportSize({width: 1280, height: 900}); await page.waitForTimeout(150); await noOverflow(); if (shots) await page.screenshot({path: path.join(shots, 'A6-admin-1280.png'), fullPage: true}); });

  // ---------- 折扣 ----------
  const openMember = async () => { await page.click('#customersWorkspace .member-card >> text=會員甲'); await page.waitForSelector('dialog.member-page'); await page.waitForTimeout(400); }, closeMember = () => page.click('dialog.member-page .bar >> text=關閉');
  const note = text => page.waitForFunction(t => document.getElementById('note').textContent.includes(t), text);
  const tight = async sel => assert.deepEqual(await page.$$eval(sel + ' button,' + sel + ' input,' + sel + ' select,' + sel + ' summary', es => es.filter(b => b.offsetParent && b.getBoundingClientRect().height < 40).map(b => b.name || b.textContent)), []);
  await step('D1 折扣 SQL 還沒套用：客人頁面沒有折扣區塊；設定頁說明尚未套用', async () => {
    await page.setViewportSize({width: 390, height: 900}); await page.locator('#customersWorkspace button:has-text("讀取"),#customersWorkspace button:has-text("重新")').first().click().catch(() => {}); await page.waitForSelector('#customersWorkspace .member-card'); await openMember(); assert.doesNotMatch(await page.innerText('dialog.member-page'), /折扣/); await closeMember();
    await page.click('text=讀取全館折扣設定'); await page.waitForSelector('text=折扣資料庫尚未套用');
    await db.exec(fs.readFileSync(path.join(root, 'supabase/review/discounts.sql'), 'utf8')); discountsOn = true;
  });
  await step('D2 不是登錄的店主：看得到紀錄，沒有送出、收回、開關', async () => {
    await page.reload(); await page.waitForFunction(() => window.ready); await page.locator('#customersWorkspace button:has-text("讀取"),#customersWorkspace button:has-text("重新")').first().click().catch(() => {}); await page.waitForSelector('#customersWorkspace .member-card');
    await openMember(); await page.waitForSelector('.member-discounts:not([hidden])'); assert.equal(await page.locator('.discount-give').count(), 0); await closeMember(); await page.click('text=讀取全館折扣設定'); await page.waitForSelector('text=只有店主本人可以開關全館折扣'); assert.equal(await page.locator('.site-discount-admin form').count(), 0);
    await q("insert into auth.users(id,email) values($1,'owner@example.com') on conflict do nothing", [ADMIN]); await q('insert into private.discount_owner(user_id) values($1)', [ADMIN]);
  });
  await step('D3 店主送折扣：送出前再確認，列出未使用；收回後變已收回；用過的不能收回', async () => {
    await page.reload(); await page.waitForFunction(() => window.ready); await page.locator('#customersWorkspace button:has-text("讀取"),#customersWorkspace button:has-text("重新")').first().click().catch(() => {}); await page.waitForSelector('#customersWorkspace .member-card'); await openMember(); await page.click('.discount-give summary');
    const give = async (kind, value, reason) => { if (!await page.isVisible('.discount-give form')) await page.click('.discount-give summary'); await page.selectOption('.discount-give [name=kind]', kind); await page.fill('.discount-give [name=value]', String(value)); await page.fill('.discount-give [name=reason]', reason); };
    await give('percent', 90, '老客人回饋'); await tight('.member-discounts'); await noOverflow(); if (shots) await page.locator('.member-discounts').screenshot({path: path.join(shots, 'D3-give-390.png')});
    await page.click('text=送出折扣'); await note('已送出折扣：9 折'); await page.waitForSelector('.discount-row[data-state=unused]'); assert.deepEqual((await q('select kind,value from private.member_discounts'))[0], {kind: 'percent', value: 10});
    await page.click('.discount-row >> text=收回'); await page.waitForSelector('.discount-row[data-state=revoked]'); await give('fixed', 30, '補償'); await page.click('text=送出折扣'); await note('折 NT$ 30');
    await q('update customer_accounts set must_change_password=false where user_id=$1', [memberId]); // A5 重設過臨時密碼
    s = await admin('admin_checkout', 'settings'); await admin('admin_checkout', 'save_settings', {version: s.version, config: {...s.config, max_unpaid_per_buyer: 9}});
    const d = (await api('config', {member_user_id: memberId}, null)).discounts.personal[0], o = await api('create', {...order('會員甲', memberId), discount: {source: 'personal', id: d.id, payable: 50}}, '9'.repeat(64)); assert.equal(o.total, 50);
    await closeMember(); await openMember(); await page.waitForSelector('.discount-row[data-state=used]'); assert.match(await page.innerText('.discount-row[data-state=used]'), new RegExp('用在 ' + o.code)); assert.equal(await page.locator('.discount-row button').count(), 0);
    for (const width of [320, 390, 1280]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(100); await noOverflow(); } await page.setViewportSize({width: 390, height: 900}); if (shots) await page.locator('.member-discounts').screenshot({path: path.join(shots, 'D3-list-390.png')});
    await closeMember(); await page.click('text=讀取自助訂單'); await page.waitForSelector('.checkout-panel .checkout-row'); await page.click('.checkout-panel .actions button:has-text("全部自助訂單")'); await page.waitForTimeout(300); await page.fill('.checkout-panel input[type=search]', o.code); await page.press('.checkout-panel input[type=search]', 'Enter'); await page.waitForTimeout(300); await page.click('.checkout-panel .checkout-row button'); await openDetail();
    assert.match((await page.innerText('.order-discount')).replace(/\s+/g, ' '), /原價 NT\$ 80 個人折扣 −NT\$ 30 應付 NT\$ 50/); await page.click('#orderDetailDialog button:has-text("確認收款 NT$ 50")'); await page.click('.pay-dialog >> button:text-is("確認收款")'); await page.waitForSelector('#orderDetailDialog button:has-text("完成交付並扣庫存")');
    await page.click('#orderDetailDialog .order-more > summary').catch(() => {}); assert.match(await page.textContent('#orderDetailDialog'), /照客人實際付的金額人工核對.*不能超過實收 NT\$ 50/); if (shots) await page.locator('.line-items').screenshot({path: path.join(shots, 'D3-order.png')}); await page.click('#orderDetailDialog >> text=關閉');
  });
  await step('D4 全館開關：開啟前再確認，95 折，時間照台灣；關閉後客人端立刻沒有', async () => {
    await page.click('text=讀取全館折扣設定'); await page.waitForSelector('.site-discount-admin form'); const tw = ms => new Date(Date.now() + ms + 8 * 3600e3).toISOString().slice(0, 16);
    await page.fill('.site-discount-admin [name=fold]', '95'); await page.fill('.site-discount-admin [name=starts_at]', tw(-3600e3)); await page.fill('.site-discount-admin [name=ends_at]', tw(86400e3)); await page.fill('.site-discount-admin [name=text]', '週年慶'); await tight('.site-discount-admin'); await noOverflow();
    await page.click('text=開啟全館折扣'); await note('全館折扣已儲存'); assert.match(await page.innerText('.site-discount-state'), /進行中：95 折/); assert.equal((await api('config', {}, null)).discounts.site.percent, 5); if (shots) await page.locator('.site-discount-admin').screenshot({path: path.join(shots, 'D4-site-390.png')});
    await page.click('text=關閉全館折扣'); await note('已關閉'); assert.equal((await api('config', {}, null)).discounts.site, null);
  });

  // 無卡存款存到整百（cardless-round-up.sql）
  const odd = async (key, member, agree) => { const id = (await q("select id from products where public_price_twd=150"))[0]?.id ?? (await q("insert into products(sku,name_zh,public_price_twd) values('ODD-150','零頭測試',150) returning id"))[0].id; await q('insert into inventory_balances(product_id,quantity_on_hand) values($1,50) on conflict(product_id) do update set quantity_on_hand=50', [id]); await q("update app_settings set value=jsonb_set(jsonb_set(value,'{payment_methods,cardless}',$1::jsonb),'{max_unpaid_per_buyer}','9') where key='self_checkout'", [JSON.stringify({bank_name: '中國信託', bank_code: '822', bank_account: '000012345678', account_name: '測試'})]); return api('create', {...order('會員甲', member), payment_method: 'cardless', items: [{id, qty: 1, expected_price: 150}], discount: {source: 'none', payable: 150}, ...(agree ? {round_up: {deposit: 200, credit: 50}} : {})}, key.repeat(64)); };
  const gifts = async () => q("select value,expires_at from private.member_discounts where reason like '無卡存款%'"), pay = async code => { await page.fill('.checkout-panel input[type=search]', code); await page.press('.checkout-panel input[type=search]', 'Enter'); await page.waitForFunction(c => { const r = [...document.querySelectorAll('.checkout-panel .checkout-row strong')]; return r.length === 1 && r[0].textContent === c; }, code); await page.click('.checkout-panel .checkout-row button'); await openDetail(); await page.getByRole('button', {name: /確認收款 NT\$ 150/}).click(); await page.waitForSelector('.pay-dialog[open]'); };
  await q("update private.member_discounts set revoked_at=now() where revoked_at is null and order_id is null");
  await step('E1 還沒套用存整百 SQL：預設仍是訂單金額，不能填 200', async () => {
    const o = await odd('e', memberId); await pay(o.code); assert.equal(await page.inputValue('.pay-dialog input'), '150'); await page.fill('.pay-dialog input', '200'); assert.ok(await page.locator('.pay-dialog button.ok').isDisabled()); await page.locator('.pay-dialog').getByRole('button', {name: '取消', exact: true}).click(); await page.click('#orderDetailDialog >> text=關閉');
  });
  await db.exec(fs.readFileSync(path.join(root, 'supabase/review/cardless-round-up.sql'), 'utf8'));
  await step('E2 會員的無卡存款 150 元：預填 200、寫明多存 50 發折扣；確認後真的發一張、收款記 150', async () => {
    const o = await odd('f', memberId, true); await pay(o.code); assert.equal(await page.inputValue('.pay-dialog input'), '200'); assert.match(await page.innerText('.pay-dialog'), /應該存 NT\$ 200[\s\S]*多存的 NT\$ 50 會發成這位會員的折扣/);
    for (const bad of ['199', '151', '300']) { await page.fill('.pay-dialog input', bad); assert.ok(await page.locator('.pay-dialog button.ok').isDisabled(), bad); } await page.fill('.pay-dialog input', '150'); assert.match(await page.innerText('.pay-result'), /全額，不發折扣/); await page.fill('.pay-dialog input', '200');
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await noOverflow(); } if (shots) await page.locator('.pay-dialog').screenshot({path: path.join(shots, 'E2-pay-390.png')});
    await page.locator('.pay-dialog button.ok').click(); await note('多存的 NT$ 50 已發成折扣'); assert.deepEqual(await gifts(), [{value: 50, expires_at: null}]); assert.equal((await q('select received_amount_twd r from orders where id=$1', [o.id]))[0].r, 150);
    await page.click('#orderDetailDialog .order-more > summary'); assert.match(await page.textContent('#orderDetailDialog'), /實際存入 NT\$ 200，差額 NT\$ 50 已發成折扣/); await page.click('#orderDetailDialog >> text=關閉');
  });
  await step('E3 只收到 150：改填 150，不發折扣；沒同意過的和訪客訂單維持原樣', async () => {
    await q('update private.member_discounts set revoked_at=now() where order_id is null and revoked_at is null'); // 剛發的折扣會自動套用，先收回才會是 150 元
    const o = await odd('b', memberId, true); await pay(o.code); await page.fill('.pay-dialog input', '150'); await page.locator('.pay-dialog button.ok').click(); await note('已確認收款，訂單待交付'); assert.equal((await gifts()).length, 1); await page.click('#orderDetailDialog >> text=關閉');
    for (const [key, who] of [['c'], ['d', memberId]]) { const g = await odd(key, who); await pay(g.code); assert.equal(await page.inputValue('.pay-dialog input'), '150'); assert.doesNotMatch(await page.innerText('.pay-dialog'), /整百|應存/); await page.locator('.pay-dialog').getByRole('button', {name: '取消', exact: true}).click(); await page.click('#orderDetailDialog >> text=關閉'); }
  });
  await step('E4 客人回報的金額不同：不預填整百、寫明不會自動發，不能填 200', async () => {
    const o = await odd('7', memberId, true); await q("update app_settings set value=value||jsonb_build_object('payment_report',jsonb_build_object('amount',150,'paid_at',now(),'proofs','[]'::jsonb),'reported_at',now()) where key='checkout_order:'||$1::text", [o.id]);
    await pay(o.code); assert.equal(await page.inputValue('.pay-dialog input'), '150'); assert.match(await page.innerText('.pay-dialog'), /應存 NT\$ 200[\s\S]*不會自動發折扣/); await page.fill('.pay-dialog input', '200'); assert.ok(await page.locator('.pay-dialog button.ok').isDisabled()); await noOverflow(); if (shots) await page.locator('.pay-dialog').screenshot({path: path.join(shots, 'E4-mismatch-390.png')});
    await page.locator('.pay-dialog').getByRole('button', {name: '取消', exact: true}).click(); await page.click('#orderDetailDialog >> text=關閉');
  });

  await browser.close(); server.close();
  const fail = results.filter(r => r[0] === 'FAIL'); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
