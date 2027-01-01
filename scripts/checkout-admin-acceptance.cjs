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
let creditOn = false; // 購物餘額 SQL 套用後才打開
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
  // 錯誤說明直接用後台現在的程式碼，不另外寫一份。
  const cloud = fs.readFileSync(path.join(root, 'cloud-admin.mjs'), 'utf8').split('\n'), real = name => { const line = cloud.filter(x => x.startsWith('function ' + name + '(')); assert.equal(line.length, 1, name); return line[0]; };
  const harness = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${styles}</head><body>
<p id="note"></p><section id="ordersWorkspace" class="card"><h2>訂單管理</h2></section><section id="customersWorkspace" class="card"><h2>客人名單</h2></section><section id="settingsWorkspace" class="card"><h2>費率與排程</h2></section>
<dialog id="orderDetailDialog"><div id="detailBody"></div><div id="detailActions"></div><button onclick="this.closest('dialog').close()">關閉</button></dialog>
<script>
// 等前端處理完用的紀錄，不靠固定時間。每個送到伺服器的請求（/rpc、/table、/order、/fn）都有編號：open＝還沒處理完，held＝測試正扣著的。
// quiet(n)：第 n 號之後才送出的請求，除了測試扣著的以外都處理完，而且沒有還沒跑的短計時器（通知寫字、收掉指示後再查）。更早就掛著的請求不算。
window.net={seq:0,open:new Set(),held:new Set(),credit:0,soon:new Set()};
{const set=window.setTimeout.bind(window),clear=window.clearTimeout.bind(window);window.setTimeout=(f,ms=0,...a)=>{if(ms>=1000)return set(f,ms,...a);const id=set(()=>{try{f(...a)}finally{net.soon.delete(id)}},ms);net.soon.add(id);return id};window.clearTimeout=id=>{net.soon.delete(id);clear(id)}}
window.quiet=n=>!net.soon.size&&[...net.open].every(id=>Number(id)<=n||net.held.has(id));window.idle=()=>quiet(0);
</script>
<script type="module">
import {initCheckoutAdminUI} from '/checkout-admin-ui.mjs';
import {createMessages} from '/admin-message.mjs';
import {createRequestState,noAnswerText,plainError} from '/request-state.mjs';
const messages=createMessages({doc:document,box:document.getElementById('note')}),requests=createRequestState((...a)=>fetch(...a));
// 回應交給前端後，等接在後面的 await 全部跑完（下一個 macrotask）才算處理完。
const handled=id=>{const c=new MessageChannel();c.port1.onmessage=()=>{net.open.delete(id);net.held.delete(id);c.port1.close()};c.port2.postMessage(0)};
const post=async(url,body)=>{const id=String(++net.seq);net.open.add(id);try{const r=await requests.fetch(url,{method:'POST',headers:{'content-type':'application/json','x-net':id},body:JSON.stringify(body)});return await r.json()}finally{handled(id)}};
// 只重現後台用到的三種 orders／圖片查詢；條件字串原樣送到本機伺服器核對。
const from=t=>{const q={t};const b=new Proxy({},{get:(_,k)=>k==='then'?(ok,no)=>post('/table',q).then(ok,no):(...a)=>{if(k==='or')q.or=a[0];if(k==='in')q.ids=a[1];return b}});return b};
const client={from,rpc:async(fn,a)=>{if(fn==='admin_member_credit'&&a.p_action==='list')net.credit++;return post('/rpc/'+fn,{fn,p_action:a.p_action,action:a.p_action,payload:a.p_payload})},
 functions:{invoke:async(name,{body})=>post('/fn/'+name,body)},
 storage:{from:b=>({getPublicUrl:p=>({data:{publicUrl:'/signed?path='+p}}),createSignedUrl:async(p,ttl)=>({data:{signedUrl:'/signed?path='+encodeURIComponent(p)+'&ttl='+ttl},error:null})})}};
${real('describe')}
${real('uncertain')}
// 和後台的 run 同一個順序：鎖住、開始一輪、停用按鈕、出錯就說明、結束一輪。
const notify=(m,error=false)=>messages.notify(m,error);
let locked=false;const run=async fn=>{if(locked){notify('上一個動作還在處理中，請等畫面更新完成再按一次。',true);return}locked=true;requests.begin();messages.begin();const controls=[...document.querySelectorAll('button')].map(b=>[b,b.disabled]);controls.forEach(([b])=>b.disabled=true);try{await fn()}catch(e){notify(describe(e),true)}finally{locked=false;messages.end();controls.forEach(([b,x])=>b.disabled=x)}};
let ui;
async function openOrder(id){const o=await post('/order',{id});const body=document.getElementById('detailBody'),actions=document.getElementById('detailActions');body.replaceChildren();actions.replaceChildren();document.getElementById('orderDetailDialog').showModal();await ui.extendOrder(o,body,actions)}
ui=initCheckoutAdminUI({client,run,notify,openOrder,messages});window.ready=true;
</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const server = http.createServer(async (req, res) => {
    const send = (code, body, type = 'application/json') => { res.writeHead(code, {'content-type': type}); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
    const body = await new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => r(d ? JSON.parse(d) : {})); });
    try {
      if (req.url === '/harness.html') return send(200, harness, 'text/html');
      if (req.url.startsWith('/rpc/')) { if (!['admin_checkout', 'admin_members', ...(discountsOn ? ['admin_discounts'] : []), ...(creditOn ? ['admin_member_credit'] : [])].includes(body.fn)) return send(200, {data: null, error: {code: 'PGRST202'}}); try { return send(200, {data: await admin(body.fn, body.action, body.payload), error: null}); } catch (e) { return send(200, {data: null, error: {code: e.code, message: e.message}}); } }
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
  const openMember = async (name = '會員甲') => { await page.click('#customersWorkspace .member-card >> text=' + name); await page.waitForSelector('dialog.member-page[open]'); await page.waitForTimeout(400); }, closeMember = () => page.click('dialog.member-page[open] .bar >> text=關閉');
  // hold('RPC 名稱:動作', {early, fake, skip})：攔住下一個完全相符的請求（/table 就寫 'table'）。預設先讓伺服器照當時狀態處理、扣住回應。
  // skip：前面幾個相符的先放過。early：先扣住請求，放行才送到伺服器。fake：換成假回應 {status, data, error}；fake.real 表示伺服器真的處理過、只是回應換掉。
  // await 它＝等到真的攔到，5 秒沒攔到就失敗並寫出在等哪一個。settled()：放行這一個，等它處理完，再等放行之後才送出的請求；別的早就掛著的請求不管。
  // caught()：前端已經沒有別的事要做，看有沒有攔到；沒攔到就取消。可以同時扣住好幾個。
  const idle = () => page.waitForFunction(() => idle());
  const holder = async () => { const wants = new Set();
    const handler = async r => { const b = r.request().postDataJSON() || {}, key = r.request().url().endsWith('/table') ? 'table' : b.fn + ':' + b.action, h = [...wants].find(x => x.key === key); if (!h || h.skip-- > 0) return r.fallback(); wants.delete(h); h.id = r.request().headers()['x-net'];
      const real = h.early || h.fake && !h.fake.real ? null : await r.fetch(); await page.evaluate(id => { net.held.add(id); }, h.id); h.got(); await h.wait; await page.evaluate(id => { net.held.delete(id); }, h.id); if (h.early && h.fake?.real) await r.fetch();
      await (h.fake ? r.fulfill({status: h.fake.status ?? 200, contentType: 'application/json', body: JSON.stringify({data: h.fake.data ?? null, error: h.fake.error ?? null})}) : r.fulfill({response: real ?? await r.fetch()})).catch(() => {}); };
    await page.route('**/rpc/*', handler); await page.route('**/table', handler);
    const hold = (key, {early = false, fake = null, skip = 0} = {}) => { assert.match(key, /^(table|admin_\w+:\w+)$/); const h = {key, early, fake, skip, id: null}, from = page.evaluate(() => net.seq); h.wait = new Promise(ok => { h.release = ok; }); let timer; const p = new Promise((ok, no) => { timer = setTimeout(() => { wants.delete(h); no(Error('5 秒內沒有攔到 ' + key)); }, 5000); h.got = () => { clearTimeout(timer); ok(); }; }); p.catch(() => {}); wants.add(h);
      p.caught = async () => { await page.waitForFunction(n => quiet(n), await from); if (h.id) return true; clearTimeout(timer); wants.delete(h); return false; };
      p.settled = async () => { assert.ok(h.id, '還沒攔到 ' + key); const n = await page.evaluate(() => net.seq); h.release(); await page.waitForFunction(id => !net.open.has(id), h.id); await page.waitForFunction(n => quiet(n), n); }; return p; };
    return {hold, stop: async () => { await page.unroute('**/rpc/*', handler); await page.unroute('**/table', handler); }}; };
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

  // 購物餘額和無卡存款存到整百（member-credit.sql）
  const odd = async (key, member, credit) => { const id = (await q("select id from products where public_price_twd=150"))[0]?.id ?? (await q("insert into products(sku,name_zh,public_price_twd) values('ODD-150','零頭測試',150) returning id"))[0].id; await q('insert into inventory_balances(product_id,quantity_on_hand) values($1,50) on conflict(product_id) do update set quantity_on_hand=50', [id]); await q("update app_settings set value=jsonb_set(jsonb_set(value,'{payment_methods,cardless}',$1::jsonb),'{max_unpaid_per_buyer}','9') where key='self_checkout'", [JSON.stringify({bank_name: '中國信託', bank_code: '822', bank_account: '000012345678', account_name: '測試'})]); return api('create', {...order('會員甲', member), payment_method: 'cardless', items: [{id, qty: 1, expected_price: 150}], discount: {source: 'none', payable: 150}, ...(credit ? {credit} : {})}, key.repeat(64)); };
  const agree = {used: 0, payable: 150, deposit: 200, agreed: '2026-12-31', lang: 'zh'}, report = (id, n) => q("update app_settings set value=value||jsonb_build_object('payment_report',jsonb_build_object('amount',$2::int,'paid_at',now(),'proofs','[]'::jsonb),'reported_at',now()) where key='checkout_order:'||$1::text", [id, n]), close = () => page.click('#orderDetailDialog >> text=關閉'), back = async () => { await page.locator('.pay-dialog').getByRole('button', {name: '取消', exact: true}).click(); await close(); }, balance = async () => Number((await q('select private.credit_balance($1) b', [memberId]))[0].b);
  const view = async code => { await page.fill('.checkout-panel input[type=search]', code); await page.press('.checkout-panel input[type=search]', 'Enter'); await page.waitForFunction(c => { const r = [...document.querySelectorAll('.checkout-panel .checkout-row strong')]; return r.length === 1 && r[0].textContent === c; }, code); await page.click('.checkout-panel .checkout-row button'); await openDetail(); }, pay = async (code, amount = 150) => { await view(code); await page.getByRole('button', {name: new RegExp('確認收款 NT\\$ ' + amount)}).click(); await page.waitForSelector('.pay-dialog[open]'); };
  await q("update private.member_discounts set revoked_at=now() where revoked_at is null and order_id is null");
  await step('E1 還沒套用購物餘額 SQL：收款預設訂單金額、不能填 200；客人頁面沒有餘額區塊', async () => {
    const o = await odd('e', memberId); await pay(o.code); assert.equal(await page.inputValue('.pay-dialog input'), '150'); await page.fill('.pay-dialog input', '200'); assert.ok(await page.locator('.pay-dialog button.ok').isDisabled()); await back(); await openMember(); assert.equal(await page.isVisible('.member-credit'), false); await closeMember();
  });
  await db.exec(fs.readFileSync(path.join(root, 'supabase/review/member-credit.sql'), 'utf8')); creditOn = true; await page.reload(); await page.waitForFunction(() => window.ready); await page.click('text=讀取自助訂單'); await page.waitForSelector('.checkout-panel .checkout-row'); await page.click('.checkout-panel .actions button:has-text("全部自助訂單")'); await page.waitForTimeout(300);
  await page.locator('#customersWorkspace button:has-text("讀取"),#customersWorkspace button:has-text("重新")').first().click().catch(() => {}); await page.waitForSelector('#customersWorkspace .member-card');
  await step('E2 無卡 150 元：預填 200、寫明差額轉餘額；確認後訂單看得到實際收到、貨款、轉餘額三個數字', async () => {
    const o = await odd('f', memberId, agree); await pay(o.code); assert.match(await page.innerText('.pay-dialog'), /客人還沒回報付款/); assert.equal(await page.inputValue('.pay-dialog input'), '150'); await back(); await report(o.id, 200); await pay(o.code); assert.equal(await page.inputValue('.pay-dialog input'), '200'); assert.match(await page.innerText('.pay-dialog'), /應該存 NT\$ 200[\s\S]*多存的 NT\$ 50 會轉成這位會員的購物餘額/);
    for (const bad of ['199', '151', '300']) { await page.fill('.pay-dialog input', bad); assert.ok(await page.locator('.pay-dialog button.ok').isDisabled(), bad); } await page.fill('.pay-dialog input', '150'); assert.match(await page.innerText('.pay-result'), /和應存的 200 不同，不會自動轉餘額/); await page.fill('.pay-dialog input', '200');
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await noOverflow(); } if (shots) await page.locator('.pay-dialog').screenshot({path: path.join(shots, 'E2-pay-390.png')});
    await page.locator('.pay-dialog button.ok').click(); await note('多存的 NT$ 50 已轉成購物餘額'); assert.equal(await balance(), 50); assert.equal((await q('select received_amount_twd r from orders where id=$1', [o.id]))[0].r, 150);
    await page.waitForFunction(() => /實際收到/.test(document.querySelector('.focus-amount')?.textContent || '')); assert.match((await page.innerText('.focus-amount')).replace(/\s+/g, ' '), /實際收到 NT\$ 200 貨款 NT\$ 150＋轉購物餘額 NT\$ 50/); await page.click('#orderDetailDialog .order-more > summary'); assert.match(await page.textContent('#orderDetailDialog'), /實際收到（對銀行帳）NT\$ 200其中貨款NT\$ 150其中轉購物餘額NT\$ 50/); if (shots) await page.locator('.order-focus').screenshot({path: path.join(shots, 'E2-order-390.png')}); await close();
  });
  await step('E3 只收到 150：不轉餘額，訂單留下原因；沒同意過的和訪客訂單維持原樣', async () => {
    const o = await odd('b', memberId, {used: 50, payable: 100}); await pay(o.code, 100); assert.equal(await page.inputValue('.pay-dialog input'), '100'); assert.doesNotMatch(await page.innerText('.pay-dialog'), /整百|應存/); await back(); assert.equal(await balance(), 0);
    const x = await odd('a', memberId, agree); await report(x.id, 200); await pay(x.code); await page.fill('.pay-dialog input', '150'); await page.locator('.pay-dialog button.ok').click(); await note('已確認收款，訂單待交付'); assert.equal(await balance(), 0); await page.click('#orderDetailDialog .order-more > summary'); assert.match(await page.textContent('#orderDetailDialog'), /沒有自動轉餘額：應存 NT\$ 200，確認的實收是 NT\$ 150/); await close();
    for (const [key, who] of [['c'], ['d', memberId]]) { const g = await odd(key, who); await pay(g.code); assert.equal(await page.inputValue('.pay-dialog input'), '150'); assert.doesNotMatch(await page.innerText('.pay-dialog'), /整百|應存/); await back(); }
  });
  await step('E4 客人回報的金額不同：寫明為什麼不會自動轉，不能填 200；回報相符才預填', async () => {
    const o = await odd('7', memberId, agree); await report(o.id, 150);
    await pay(o.code); assert.match(await page.innerText('#orderDetailDialog'), /客人少回報 NT\$ 50/); assert.equal(await page.inputValue('.pay-dialog input'), '150'); assert.match(await page.innerText('.pay-dialog'), /應存 NT\$ 200[\s\S]*客人回報的金額和應存金額不同/); await page.fill('.pay-dialog input', '200'); assert.ok(await page.locator('.pay-dialog button.ok').isDisabled()); await noOverflow(); if (shots) await page.locator('.pay-dialog').screenshot({path: path.join(shots, 'E4-mismatch-390.png')}); await back();
    await report(o.id, 200); await pay(o.code); assert.match(await page.innerText('#orderDetailDialog'), /金額相符（存到整百，多存 NT\$ 50）/); assert.equal(await page.inputValue('.pay-dialog input'), '200'); await back();
  });
  await step('E5 客人頁面：餘額和每筆增減；店主補償、更正要填原因；不夠扣會說明；取消不送出', async () => {
    await openMember(); await page.waitForSelector('.member-credit:not([hidden])'); let t = await page.innerText('.member-credit'); assert.match(t, /目前餘額 NT\$ 0/); assert.match(t, /\+NT\$ 50[\s\S]*無卡存款差額（訂單 WJ-/); assert.match(t, /系統自動發放（.*確認收款）/); assert.match(t, /−NT\$ 50[\s\S]*折抵/);
    await page.click('.member-credit .discount-give > summary'); const send = async (kind, amount, reason) => { await page.selectOption('.member-credit [name=kind]', kind); await page.fill('.member-credit [name=amount]', amount); await page.fill('.member-credit [name=reason]', reason); await page.click('.member-credit button[type=submit]'); };
    await send('grant', '80', '出貨延遲'); await note('餘額已更新：+NT$ 80，目前 NT$ 80'); assert.equal(await balance(), 80); assert.match(await page.innerText('.member-credit'), /店主補償[\s\S]*原因：出貨延遲/); await page.click('.member-credit .discount-give > summary'); await send('adjust:comp', '-30', '更正金額'); await note('餘額已更新：−NT$ 30，目前 NT$ 50'); await page.click('.member-credit .discount-give > summary'); await send('adjust:comp', '-51', '更正金額'); await note('餘額不夠扣，這次沒有更改'); await send('grant', '-5', '更正金額'); await note('補償金額請填 1 到 100000'); assert.equal(await balance(), 50);
    for (const width of [320, 390, 1280]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(100); await noOverflow(); } await page.setViewportSize({width: 390, height: 900}); if (shots) await page.locator('.member-credit').screenshot({path: path.join(shots, 'E5-credit-390.png')}); await closeMember();
  });

  await step('E6 退款：訂單頁列出用掉的餘額和多存的差額；退款歸還、已退現金都記得到，超過就擋', async () => {
    const o = await odd('8', memberId, {used: 50, payable: 100}); await pay(o.code, 100); await page.locator('.pay-dialog button.ok').click(); await note('已確認收款'); await close();
    await q("update orders set status='refund_pending' where id=$1", [o.id]);
    await view(o.code); assert.match(await page.innerText('.refund-discount'), /用了購物餘額 NT\$ 50。退款不會自動歸還，先記錄實際退款，再到會員頁用「退款歸還餘額」，最多 NT\$ 50/); await noOverflow(); await close(); await openMember(); await page.waitForSelector('.member-credit:not([hidden])');
    const send = async (kind, fields) => { await page.click('.member-credit .discount-give > summary'); await page.selectOption('.member-credit [name=kind]', kind); for (const [k, x] of Object.entries(fields)) k === 'channel' ? await page.selectOption('.member-credit [name=channel]', x) : await page.fill(`.member-credit [name=${k}]`, x); await page.click('.member-credit button[type=submit]'); };
    await send('restore', {amount: '50', order_code: o.code, reason: '客人退貨'}); await note('請先在訂單記錄實際退給客人的現金'); await q("update orders set refund_amount_twd=100 where id=$1", [o.id]); await page.click('.member-credit .discount-give > summary');
    await send('restore', {amount: '50', order_code: o.code, reason: '客人退貨'}); await note('餘額已更新：+NT$ 50，目前 NT$ 50'); assert.match(await page.innerText('.member-credit'), /退款，歸還/); await send('restore', {amount: '1', order_code: o.code, reason: '客人退貨'}); await note('超過這張訂單還沒歸還的餘額'); await page.click('.member-credit .discount-give > summary');
    const cash = Number((await q('select private.credit_cash($1) c', [memberId]))[0].c); await send('overpaid', {amount: '30', reason: '客人多轉'}); await note('餘額已更新：+NT$ 30'); await send('cash_out', {amount: String(cash + 30), channel: 'jkopay', reason: '客人要現金'}); await note('還不要退錢，先按「開始退款」'); assert.match(await page.innerText('.cash-out-pending'), /退現金 [0-9A-F]{8}：.*街口轉帳，會員餘額[\s\S]*還不要退錢/); assert.equal(await page.locator('.cash-out-pending form').count(), 0); assert.match(await page.innerText('.credit-pools'), /客人多付的現金 NT\$ 0/); if (shots) await page.locator('.cash-out-pending').screenshot({path: path.join(shots, 'E6-pending-390.png')});
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(100); await noOverflow(); }
    await page.click('text=沒有退，取消並加回'); await note('已經取消並加回餘額，不要再退錢'); assert.equal(await page.locator('.cash-out-pending').count(), 0); await send('cash_out', {amount: String(cash + 30), channel: 'linepay', reason: '客人要現金'}); await page.waitForSelector('.cash-out-pending');
    const tw = new Date(Date.now() + 8 * 36e5 - 6e4).toISOString().slice(0, 16); await page.click('text=開始退款 >> nth=-1'); await note('請照下面的說明做'); assert.match(await page.innerText('.cash-out-pending'), /現在用LINE Pay退[\s\S]*只退這一次/); if (shots) await page.locator('.cash-out-pending').screenshot({path: path.join(shots, 'E6-started-390.png')}); await page.fill('.cash-out-pending [name=refunded_at]', tw); await page.fill('.cash-out-pending [name=reference]', 'ab123'); await page.click('.cash-out-pending button[type=submit]'); await note('已經確認退給客人，不要再退錢'); assert.match(await page.innerText('.member-credit'), /已退現金・LINE Pay[\s\S]*退款編號 [0-9A-F]{8}・實際退款.*序號末碼 AB123/); await send('cash_out', {amount: '1', reason: '再退一次'}); await note('先不要退錢');
    for (const width of [320, 390, 1280]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(100); await noOverflow(); } await page.setViewportSize({width: 390, height: 900}); if (shots) await page.locator('.member-credit').screenshot({path: path.join(shots, 'E6-credit-390.png')}); await closeMember();
  });

  const fresh = async id => { const at = (await q('select started_at::text a from private.member_cash_outs where id=$1', [id]))[0].a; return {seen_started_at: at, ...(at ? {unpaid_checked: true} : {})}; };
  await step('E8 退現金的回應遺失：別的頁面已確認或取消後，原頁重送和舊畫面都不會叫人再退錢', async () => {
    const other = (action, payload) => admin('admin_member_credit', action, {user_id: memberId, ...payload}), waiting = async () => (await q("select id from private.member_cash_outs where state='pending'"))[0]?.id, said = () => page.textContent('#note'), at = new Date(Date.now() - 6e4).toISOString();
    let drop = ''; await page.route('**/rpc/*', async r => { if (!drop || r.request().postDataJSON()?.action !== drop) return r.continue(); drop = ''; await r.fetch(); await r.abort(); }); const lose = async action => { drop = action; };
    await other('overpaid', {id: crypto.randomUUID(), amount: 30, reason: '客人多轉'});
    for (const [end, words] of [['cash_out_done', '已經確認退給客人，不要再退錢'], ['cash_out_cancel', '已經取消並加回餘額，不要再退錢']]) {
      await openMember(); await page.waitForSelector('.member-credit:not([hidden])'); await page.click('.member-credit .discount-give > summary'); await page.selectOption('.member-credit [name=kind]', 'cash_out'); await page.fill('.member-credit [name=amount]', '10'); await page.fill('.member-credit [name=reason]', '客人要現金');
      await lose('cash_out'); await page.click('.member-credit button[type=submit]'); await page.waitForFunction(() => /不確定這次購物餘額有沒有記到。先不要退錢/.test(document.getElementById('note').textContent)); const id = await waiting(); assert.ok(id, '資料庫已經預留');
      if (end === 'cash_out_done') { await other('cash_out_start', {id}); await other(end, {id, refunded_at: at, reference: 'LOST1'}); } else await other(end, {id, reason: '沒退成', seen_started_at: null});
      await page.click('.member-credit button[type=submit]'); await note(words); assert.doesNotMatch(await said(), /請照下面的說明做|已預留/); assert.equal(await page.locator('.cash-out-pending').count(), 0); await closeMember();
    }
    // 這一頁看到「還沒開始」，別的頁面先開始：這一頁再按，只會被叫去查。
    const id = crypto.randomUUID(); await other('cash_out', {id, amount: 10, reason: '客人要現金', channel: 'linepay'}); await openMember(); await page.waitForSelector('.cash-out-pending'); assert.match(await page.innerText('.cash-out-pending'), /還不要退錢/);
    await other('cash_out_start', {id}); await page.click('.cash-out-pending >> text=開始退款 >> nth=-1'); await note('可能退過了。先查付款紀錄，不要直接再退'); assert.match(await page.innerText('.cash-out-pending'), /已經開始退款（.*先查LINE Pay的付款紀錄[\s\S]*已經退過就直接填下面兩格/); assert.doesNotMatch(await page.innerText('.cash-out-pending'), /現在用/);
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(100); await noOverflow(); } if (shots) await page.locator('.cash-out-pending').screenshot({path: path.join(shots, 'E8-other-page-390.png')});
    // 這時別的頁面結案，舊畫面按確認：擋下並說不要再退。
    await other('cash_out_cancel', {id, reason: '查過沒有退', ...await fresh(id)}); await page.fill('.cash-out-pending [name=refunded_at]', new Date(Date.now() + 8 * 36e5 - 6e4).toISOString().slice(0, 16)); await page.fill('.cash-out-pending [name=reference]', 'STALE'); await page.click('.cash-out-pending button[type=submit]'); await note('不要再退錢；請重新開啟客人頁面'); assert.equal(await page.locator('.cash-out-pending').count(), 0, '出錯後換成最新狀態'); await closeMember();
    // 開始退款的回應遺失：不會誤說可以退，重按只會叫人查。
    const two = crypto.randomUUID(); await other('cash_out', {id: two, amount: 10, reason: '客人要現金', channel: 'linepay'}); await openMember(); await page.waitForSelector('.cash-out-pending'); await lose('cash_out_start'); await page.click('.cash-out-pending >> text=開始退款 >> nth=-1'); await page.waitForFunction(() => /不確定這次購物餘額有沒有記到。先不要退錢/.test(document.getElementById('note').textContent)); assert.match(await page.innerText('.cash-out-pending'), /已經開始退款[\s\S]*先查LINE Pay的付款紀錄/); assert.doesNotMatch(await page.innerText('.cash-out-pending'), /現在用/); await other('cash_out_cancel', {id: two, reason: '沒退成', ...await fresh(two)}); await closeMember();
  });

  await step('E9 跨頁取消：舊畫面取消被擋；開始的回應晚到、切走、斷線、出錯、別頁結案，都先收掉付款指示再查同一筆', async () => {
    const other = (action, payload) => admin('admin_member_credit', action, {user_id: memberId, ...payload}), box = () => page.innerText('.cash-out-pending'), live = /現在用LINE Pay退/, start = () => page.click('.cash-out-pending >> text=開始退款 >> nth=-1'), calm = () => page.waitForFunction(() => !/現在用/.test(document.querySelector('.cash-out-pending')?.innerText || ''), null, {timeout: 12000}), cash = async () => Number((await q('select private.credit_cash($1) c', [memberId]))[0].c);
    const wipe = () => page.evaluate(() => { document.getElementById('note').textContent = ''; }), reserve = async () => { await wipe(); const id = crypto.randomUUID(); await other('cash_out', {id, amount: 10, reason: '客人要現金', channel: 'linepay'}); await openMember(); await page.waitForSelector('.cash-out-pending'); return id; }, before = await cash();
    // 這一頁是舊畫面（未開始），別的頁面已開始：按取消被擋，錢沒有加回，畫面換成先查付款紀錄。
    let id = await reserve(); await other('cash_out_start', {id}); await page.click('text=沒有退，取消並加回'); await note('這次沒有取消。不要退錢'); assert.equal(await cash(), before - 10); assert.match(await box(), /已經開始退款/); await page.click('text=沒有退，取消並加回'); await note('已經取消並加回餘額，不要再退錢'); assert.equal(await cash(), before); await closeMember();
    // 開始的回應還在路上，別的頁面查過後取消：回應到了也不會叫人退。
    id = await reserve(); await page.route('**/rpc/*', async r => { if (r.request().postDataJSON()?.action !== 'cash_out_start') return r.fallback(); const x = await r.fetch(); await other('cash_out_cancel', {id, reason: '查過沒有退', ...await fresh(id)}); await r.fulfill({response: x}); }); await page.evaluate(() => { window.__said = []; new MutationObserver(() => { if (/現在用/.test(document.body.innerText)) window.__said.push(1); }).observe(document.body, {subtree: true, childList: true, characterData: true}); });
    await start(); await note('已經取消並加回餘額，不要再退錢'); assert.equal(await page.locator('.cash-out-pending').count(), 0); assert.equal(await page.evaluate(() => window.__said.length), 0, '中途也沒有出現付款指示'); assert.equal(await cash(), before); await page.unroute('**/rpc/*'); await closeMember();
    // 斷線、切走再回來：指示收掉，填到一半的留著。
    id = await reserve(); await start(); await note('請照下面的說明做'); assert.match(await box(), live); await page.fill('.cash-out-pending [name=reference]', 'HALF1'); await page.evaluate(() => window.dispatchEvent(new Event('offline'))); assert.doesNotMatch(await box(), live); assert.match(await box(), /先查LINE Pay的付款紀錄/); await page.evaluate(() => window.dispatchEvent(new Event('online'))); await page.waitForTimeout(300); assert.equal(await page.inputValue('.cash-out-pending [name=reference]'), 'HALF1'); await other('cash_out_cancel', {id, reason: '查過沒有退', ...await fresh(id)}); await page.evaluate(() => window.dispatchEvent(new Event('online'))); await note('已經取消並加回餘額，不要再退錢'); assert.equal(await page.locator('.cash-out-pending').count(), 0); await closeMember();
    id = await reserve(); await start(); await page.waitForFunction(() => /現在用/.test(document.querySelector('.cash-out-pending')?.innerText || '')); await page.evaluate(() => { Object.defineProperty(document, 'hidden', {value: true, configurable: true}); document.dispatchEvent(new Event('visibilitychange')); }); assert.doesNotMatch(await box(), live); await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(300); assert.doesNotMatch(await box(), live); await other('cash_out_cancel', {id, reason: '查過沒有退', ...await fresh(id)}); await closeMember();
    // 正在顯示付款指示時，別的頁面結案：不用碰畫面，幾秒內自己收掉。
    id = await reserve(); await start(); await page.waitForFunction(() => /現在用/.test(document.querySelector('.cash-out-pending')?.innerText || '')); await other('cash_out_cancel', {id, reason: '查過沒有退', ...await fresh(id)}); await calm(); await note('已經取消並加回餘額，不要再退錢'); await closeMember();
    // 顯示付款指示時按確認出錯：錯誤和付款指示不會同時出現。
    id = await reserve(); await start(); await page.waitForFunction(() => /現在用/.test(document.querySelector('.cash-out-pending')?.innerText || '')); await page.fill('.cash-out-pending [name=refunded_at]', '2020-01-01T00:00'); await page.fill('.cash-out-pending [name=reference]', 'ERROR'); await page.click('.cash-out-pending button[type=submit]'); await note('請填實際退款時間'); assert.doesNotMatch(await box(), live); assert.equal(await page.inputValue('.cash-out-pending [name=reference]'), 'ERROR');
    // 末碼和同一天另一筆相同：不能取消，寫說明才結案。
    const now = new Date(Date.now() + 8 * 36e5 - 6e4).toISOString().slice(0, 16); await page.fill('.cash-out-pending [name=refunded_at]', now); await page.fill('.cash-out-pending [name=reference]', 'ab123'); await page.click('.cash-out-pending button[type=submit]'); await note('還沒結案：同一天已經有一筆'); assert.equal(await page.isVisible('text=沒有退，取消並加回'), false); for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(100); await noOverflow(); } if (shots) await page.locator('.cash-out-pending').screenshot({path: path.join(shots, 'E9-same-390.png')});
    await page.fill('.cash-out-pending [name=note]', '兩筆付款紀錄都有截圖'); await page.click('.cash-out-pending button[type=submit]'); await note('已經確認退給客人，不要再退錢'); assert.match(await page.innerText('.member-credit'), /末碼和另一筆相同：兩筆付款紀錄都有截圖/); await closeMember();
  });

  await step('E10 亂序回應：舊查詢晚到不能蓋掉結案，也不會再叫人退錢；付款指示準時到期；做別的餘額操作會收掉', async () => {
    const other = (action, payload) => admin('admin_member_credit', action, {user_id: memberId, ...payload}), box = () => page.innerText('.cash-out-pending'), live = /現在用LINE Pay退/, start = () => page.click('.cash-out-pending >> text=開始退款 >> nth=-1'), shown = () => page.waitForFunction(() => /現在用/.test(document.querySelector('.cash-out-pending')?.innerText || '')), gone = ms => page.waitForFunction(() => !/現在用/.test(document.querySelector('.cash-out-pending')?.innerText || ''), null, {timeout: ms, polling: 50});
    const hide = x => page.evaluate(x => { if (x) Object.defineProperty(document, 'hidden', {value: true, configurable: true}); else delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }, x), cash = async () => Number((await q('select private.credit_cash($1) c', [memberId]))[0].c), closeOther = async id => other('cash_out_cancel', {id, reason: '查過沒有退', ...await fresh(id)}).catch(() => {});
    const reserve = async () => { await page.evaluate(() => { document.getElementById('note').textContent = ''; }); const id = crypto.randomUUID(); await other('cash_out', {id, amount: 10, reason: '客人要現金', channel: 'linepay'}); await openMember(); await page.waitForSelector('.cash-out-pending'); return id; };
    const {hold, stop} = await holder();
    await other('overpaid', {id: crypto.randomUUID(), amount: 90, reason: '客人多轉'});
    await page.evaluate(() => { window.__pay = 0; new MutationObserver(() => { if (/現在用/.test(document.querySelector('.cash-out-pending')?.textContent || '')) window.__pay++; }).observe(document.body, {subtree: true, childList: true, characterData: true}); }); const pays = () => page.evaluate(() => window.__pay);
    let turn = 0; const at = () => new Date(Date.now() - 6e4).toISOString(), ends = {
      取消: [id => closeOther(id), '已經取消並加回餘額，不要再退錢'], 已付: [id => other('cash_out_done', {id, refunded_at: at(), reference: 'E10O' + turn}), '已經確認退給客人，不要再退錢'], 撞碼: [id => other('cash_out_done', {id, refunded_at: at(), reference: 'AB123'}), '在別的畫面有變動。不要再退錢']};
    for (const when of ['讀取後', '讀取前']) for (const [kind, [end, words]] of Object.entries(ends)) {
      turn++; const name = when + '延遲・' + kind, id = await reserve(), held = hold('admin_member_credit:list', {early: when === '讀取前'}), before = await pays(); await start(); await held; assert.match(await box(), /正在確認最新狀態，先不要退錢/); await hide(true); await end(id); const now = await cash(); await hide(false); await note(words);
      if (kind === '撞碼') assert.match(await box(), /已經填過付款時間[\s\S]*不要再退錢/); else assert.equal(await page.locator('.cash-out-pending').count(), 0);
      const text = await page.innerText('.member-credit'); await held.settled(); assert.equal(await page.innerText('.member-credit'), text, name + '：舊回應到了，畫面不變'); await note('不要再退錢'); assert.equal(await pays(), before, name + '：連一瞬間也沒有付款指示'); assert.match(text, new RegExp('客人多付的現金 NT\\$ ' + now)); await closeMember();
      if (kind === '撞碼') await other('cash_out_done', {id, refunded_at: at(), reference: 'AB123', note: '兩筆都有截圖'});
    }
    // 沒有切走、只是斷線：還在等的查詢一樣作廢。
    let id = await reserve(), held = hold('admin_member_credit:list'), before = await pays(); await start(); await held; await page.evaluate(() => window.dispatchEvent(new Event('offline'))); await held.settled(); await note('先查付款紀錄，不要直接退'); assert.equal(await pays(), before); assert.match(await box(), /已經開始退款/); await closeOther(id); await closeMember();
    // 輪詢的回應卡住：從送出查詢起算 10 秒就收掉，不等回應；舊回應晚到也不會續期。
    id = await reserve(); await start(); await shown(); held = hold('admin_member_credit:list'); await held; await closeOther(id); const t = Date.now(); await gone(11000); assert.ok(Date.now() - t <= 10300, '別頁取消後 ' + (Date.now() - t) + ' 毫秒才收掉'); before = await pays(); await held.settled(); assert.equal(await pays(), before); await closeMember();
    // 一直查得到也只顯示 60 秒。做別的餘額操作或出錯，馬上收掉；有待處理的退款就不能再預留。
    id = await reserve(); await start(); await shown(); const t2 = Date.now(); await gone(62000); assert.ok(Date.now() - t2 > 55000 && Date.now() - t2 <= 60500, '顯示了 ' + (Date.now() - t2) + ' 毫秒'); assert.match(await box(), /一次只用一個畫面退款/); await closeOther(id); await closeMember();
    id = await reserve(); await start(); await shown(); await page.click('.member-credit .discount-give > summary'); assert.equal(await page.locator('.member-credit [name=kind] option[value=cash_out]').evaluate(o => o.disabled), true); assert.match(await box(), live);
    await page.selectOption('.member-credit [name=kind]', 'restore'); await page.fill('.member-credit [name=amount]', '5'); await page.fill('.member-credit [name=order_code]', 'WJ-0101-AAAA'); await page.fill('.member-credit [name=reason]', '測試'); await page.click('.member-credit .discount-give button[type=submit]'); await note('找不到這位會員的這張訂單'); assert.doesNotMatch(await box(), live); if (shots) await page.locator('.cash-out-pending').screenshot({path: path.join(shots, 'E10-calm-390.png')});
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(100); await noOverflow(); } await page.click('text=沒有退，取消並加回'); await note('已經取消並加回餘額，不要再退錢'); assert.match(await page.innerText('.member-credit'), /退現金取消，加回・LINE Pay/); await stop(); await closeMember();
  });

  // E11、E12 共用。只看開著的那個視窗，舊版留在頁面上的視窗才不會混進來。
  const win = 'dialog.member-page[open] ', other = (action, payload) => admin('admin_member_credit', action, {user_id: memberId, ...payload}), refund = {
    box: () => page.innerText(win + '.cash-out-pending'), start: () => page.click(win + '.cash-out-pending >> text=開始退款 >> nth=-1'), shown: () => page.waitForFunction(w => /現在用/.test(document.querySelector(w + '.cash-out-pending')?.innerText || ''), win), inside: () => page.evaluate(w => document.querySelector(w + '.dialog-message')?.textContent || '', win), lists: () => page.evaluate(() => net.credit),
    reopen: async name => { await openMember(name); await page.waitForSelector(win + '.member-credit:not([hidden])'); }, reserve: async name => { const id = crypto.randomUUID(); await other('cash_out', {id, amount: 10, reason: '客人要現金', channel: 'linepay'}); await refund.reopen(name); await page.waitForSelector(win + '.cash-out-pending'); return id; }, done: async id => other('cash_out_cancel', {id, reason: '查過沒有退', ...await fresh(id)}), wipe: () => page.evaluate(() => { document.getElementById('note').textContent = ''; })}, esc = () => page.keyboard.press('Escape'), leaves = {按鈕: closeMember, Esc: esc};

  await step('E11 關掉會員視窗（按鈕或 Esc）再重開：切回、恢復連線、返回頁面分開測，舊視窗都不再查詢、不改新視窗的通知', async () => {
    const {box, start, shown, inside, lists, reopen, reserve, done, wipe} = refund, {hold, stop} = await holder();
    const events = {切回: () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))), 恢復連線: () => page.evaluate(() => window.dispatchEvent(new Event('online'))), 返回頁面: () => page.evaluate(() => window.dispatchEvent(new Event('pageshow')))};
    for (const [how, leave] of Object.entries(leaves)) for (const [what, fire] of Object.entries(events)) for (const order of ['關掉後才觸發', '查詢途中關掉']) {
      const name = [how, what, order].join('・'), id = await reserve(); let sent = true, held;
      if (order === '關掉後才觸發') { held = hold('admin_member_credit:list', {early: true}); await leave(); await fire(); sent = await held.caught(); } else { held = hold('admin_member_credit:list', {early: true}); await fire(); await held; await leave(); }
      // 新視窗開始退款後，舊視窗的查詢才讀到「已開始」。
      await reopen(); await start(); await shown(); await page.waitForFunction(w => /請照下面的說明做/.test(document.querySelector(w + '.dialog-message')?.textContent || ''), win); const text = await inside(); if (sent) await held.settled(); else await idle();
      assert.equal(await inside(), text, name + '：舊視窗不能改新視窗的通知'); assert.match(await box(), /現在用LINE Pay退/, name); if (order === '關掉後才觸發') assert.equal(sent, false, name + '：不再查詢'); assert.equal(await page.locator('dialog.member-page').count(), 1, name + '：舊視窗已移除');
      await leave(); await done(id); await wipe();
    }
    // 顯示付款指示時關掉，計時器也跟著停。
    for (const [how, leave] of Object.entries(leaves)) { const id = await reserve(); await start(); await shown(); await idle(); await leave(); const n = await lists(); await page.waitForTimeout(4500); assert.equal(await lists(), n, how + '：關掉後輪詢停了'); await done(id); await wipe(); }
    // 開始後再查的那一次還在路上就按 Esc，別的頁面取消；重開後舊回應才到：新視窗維持已加回，沒有「請照下面的說明做」。
    const id = await reserve(), held = hold('admin_member_credit:list'); await start(); await held; await esc(); await done(id); await reopen(); const credit = () => page.innerText(win + '.member-credit'), before = await credit(); assert.match(before, /退現金取消，加回/); await held.settled(); assert.equal(await credit(), before); assert.doesNotMatch(await inside() + await page.textContent('#note'), /請照下面的說明做|現在用/); await stop(); await closeMember();
  });

  await step('E12 關窗後才到的回應：不讓購物餘額消失、不卡住新視窗的訂單；中性通知不受會員名稱影響', async () => {
    const {box, start, shown, reopen, reserve, done, wipe} = refund, {hold, stop} = await holder(), ordersReady = () => page.waitForFunction(w => { const t = document.querySelector(w + '.member-orders')?.innerText || ''; return t && !/讀取訂單中/.test(t); }, win);
    // 舊視窗的「資料庫還沒套用」錯誤晚到：之後每次開會員都還看得到餘額和已開始的退款。
    for (const [how, leave] of Object.entries(leaves)) for (const code of ['PGRST202', '42883']) {
      const id = crypto.randomUUID(); await other('cash_out', {id, amount: 10, reason: '客人要現金', channel: 'linepay'}); const held = hold('admin_member_credit:list', {fake: {error: {code, message: 'missing'}}}); await openMember(); await held; await leave(); await reopen(); await start(); await shown(); await held.settled(); assert.match(await box(), /現在用LINE Pay退/); await leave(); await reopen(); assert.match(await box(), /已經開始退款/, how + '・' + code); await leave(); await done(id); await wipe();
    }
    // 開始退款、或開始後的查詢還沒回來就按 Esc 重開：訂單不必等它，馬上讀得到；放行後也正常。
    for (const action of ['cash_out_start', 'list']) { const id = await reserve(); await wipe(); const held = hold('admin_member_credit:' + action); await start(); await held; await esc(); await reopen(); await ordersReady(); const orders = await page.innerText(win + '.member-orders'); assert.match(orders, /WJ-/, action); assert.match(await box(), /已經開始退款/);
      // 舊動作還沒完成時點訂單：視窗留著並說明，不會關了又開不了。
      await page.click(win + '.member-order'); await note('上一個動作還在處理中'); assert.equal(await page.locator(win).count(), 1); assert.equal(await page.locator('#orderDetailDialog[open]').count(), 0);
      await wipe(); await held.settled(); assert.equal(await page.innerText(win + '.member-orders'), orders, action + '：放行後訂單不變'); assert.match(await box(), /已經開始退款/); assert.doesNotMatch(await box() + await page.textContent('#note'), /現在用|請照下面/); if (action === 'cash_out_start') await note('剛才關掉了「'); assert.equal(await page.locator('dialog.member-page').count(), 1);
      await page.click(win + '.member-order'); await page.waitForSelector('#orderDetailDialog[open]'); assert.equal(await page.locator('dialog.member-page').count(), 0); await page.click('#orderDetailDialog >> text=關閉'); await done(id); await wipe(); }
    // 訂單讀取失敗：寫明讀不到，可以再讀一次。
    { const held = hold('admin_members:orders', {fake: {error: {code: 'XX000', message: 'x'}}}); await openMember(); await held; await held.settled(); assert.match(await page.innerText(win + '.member-orders'), /訂單暫時讀不到/); await page.click(win + '.member-orders >> text=再讀一次'); await page.waitForSelector(win + '.member-order'); assert.doesNotMatch(await page.innerText(win + '.member-orders'), /讀不到/); await closeMember(); }
    // 測試工具本身：同時扣住訂單、備註（/table）和修改紀錄，放行一個不會被另一個卡住，也不會提早放行。
    await page.reload(); await page.waitForFunction(() => window.ready); await page.locator('#customersWorkspace button:has-text("讀取"),#customersWorkspace button:has-text("重新")').first().click(); await page.waitForSelector('#customersWorkspace .member-card'); await idle(); // 備註讀過就記住，重新載入才會再讀
    { const orders = hold('admin_members:orders'), notes = hold('table'), history = hold('admin_members:history'); await openMember(); await orders; await page.click(win + '.member-history > summary'); await history; assert.match(await page.innerText(win + '.member-orders'), /讀取訂單中/); await orders.settled(); await notes; assert.match(await page.innerText(win + '.member-orders'), /WJ-/); assert.match(await page.innerText(win + '.member-history'), /讀取中/);
      const t = Date.now(); await notes.settled(); assert.ok(Date.now() - t < 3000); assert.match(await page.innerText(win + '.member-history'), /讀取中/); await history.settled(); assert.doesNotMatch(await page.innerText(win + '.member-history'), /讀取中/); const never = hold('admin_discounts:nothing');
      // 沒有標記、一直掛著的修改紀錄：放行訂單不會等它。
      await closeMember(); let letGo; const hang = async r => { if (r.request().postDataJSON()?.action !== 'history') return r.fallback(); await new Promise(ok => { letGo = ok; }); await r.continue().catch(() => {}); }; await page.route('**/rpc/*', hang); const again = hold('admin_members:orders'); await openMember(); await again; await page.click(win + '.member-history > summary'); await page.waitForTimeout(200); const t3 = Date.now(); await again.settled(); assert.ok(Date.now() - t3 < 3000, '被無關的請求卡住'); assert.match(await page.innerText(win + '.member-history'), /讀取中/); letGo(); await idle(); await page.unroute('**/rpc/*', hang); await assert.rejects(never, /5 秒內沒有攔到 admin_discounts:nothing/); await closeMember(); }
    // 會員名稱剛好是連線錯誤的關鍵字：成功或 503 都只有同一句中性通知。
    const rename = async name => { await q('update public.customer_accounts set line_name=$2 where user_id=$1', [memberId, name]); await page.locator('#customersWorkspace button:has-text("讀取"),#customersWorkspace button:has-text("重新")').first().click(); await page.waitForSelector('#customersWorkspace .member-card >> text=' + name); await idle(); };
    for (const name of ['Gateway', 'timeout', 'Failed to fetch']) { await rename(name); for (const answer of [null, {status: 503, error: {message: 'upstream connect error'}}]) {
      const id = await reserve(name); await wipe(); const held = hold('admin_member_credit:cash_out_start', {fake: answer}); await start(); await held; await esc(); await held.settled(); assert.equal(await page.textContent('#note'), `剛才關掉了「${name}」的視窗，購物餘額的動作可能已經完成。請重新開啟這位客人看最新狀態。`); await reopen(name); assert.match(await box(), answer ? /還不要退錢：先按「開始退款」/ : /已經開始退款/); await closeMember(); await done(id); } }
    await rename('會員甲'); await stop();
  });

  await db.exec(fs.readFileSync(path.join(root, 'supabase/review/discount-minimum.sql'), 'utf8')); await page.reload(); await page.waitForFunction(() => window.ready); await page.locator('#customersWorkspace button:has-text("讀取"),#customersWorkspace button:has-text("重新")').first().click().catch(() => {}); await page.waitForSelector('#customersWorkspace .member-card');
  await step('E7 促銷最低消費：不填就是滿 101 折 100；太低會擋；送出前和清單都寫出來', async () => {
    await openMember(); await page.waitForSelector('.member-discounts:not([hidden]) .discount-give'); const send = async (value, min) => { await page.click('.member-discounts .discount-give > summary'); await page.fill('.member-discounts [name=value]', value); await page.fill('.member-discounts [name=min_spend]', min); await page.fill('.member-discounts [name=reason]', '新年活動'); await page.click('.member-discounts button[type=submit]'); };
    await send('100', '100'); await note('最低消費要大於折扣金額'); await page.click('.member-discounts .discount-give > summary'); await send('100', ''); await note('已送出折扣'); await page.waitForFunction(() => /滿 NT\$ 101/.test(document.querySelector('.member-discounts').innerText)); assert.equal((await q('select min_spend m from private.member_discounts where revoked_at is null order by created_at desc limit 1'))[0].m, 101);
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(100); await noOverflow(); } await closeMember();
  });

  await step('E13 折扣視窗：設定各用各的，舊回應不會漏掉最低消費；關窗後的送出、收回不會跑到別的會員，也不會重複送', async () => {
    const [{id: second}] = await q("insert into auth.users(email,raw_user_meta_data) values('second@example.com',$1) returning id", [JSON.stringify({wj_member: 'true', line_id: 'second-line', line_name: '會員乙'})]); await page.locator('#customersWorkspace button:has-text("讀取"),#customersWorkspace button:has-text("重新")').first().click(); await page.waitForSelector('#customersWorkspace .member-card >> text=會員乙');
    const {hold, stop} = await holder(), sec = win + '.member-discounts ', wipe = refund.wipe, rows = user => q('select value,min_spend m,revoked_at is not null r from private.member_discounts where user_id=$1 order by created_at', [user]), text = () => page.innerText(sec), all = async () => (await page.innerText(win)) + await page.textContent('#note');
    const show = async name => { await openMember(name); await page.waitForSelector(sec + '.discount-give'); }, fill = async (value, min, reason) => { if (!await page.isVisible(sec + '[name=value]')) await page.click(sec + '.discount-give > summary'); await page.fill(sec + '[name=value]', value); await page.fill(sec + '[name=min_spend]', min); await page.fill(sec + '[name=reason]', reason); }, send = () => page.click(sec + 'button[type=submit]');
    // 甲的舊設定（還沒有最低消費）晚到：乙仍送出自己填的滿 500。
    for (const [how, leave] of Object.entries(leaves)) { await page.reload(); await page.waitForFunction(() => window.ready); await page.locator('#customersWorkspace button:has-text("讀取"),#customersWorkspace button:has-text("重新")').first().click(); await page.waitForSelector('#customersWorkspace .member-card >> text=會員乙'); const held = hold('admin_discounts:status', {fake: {data: {owner: true, site: null}}}); await openMember(); await held; await leave(); await show('會員乙'); await fill('100', '500', how); await held.settled(); assert.equal(await page.inputValue(sec + '[name=min_spend]'), '500'); await send(); await note('已送出折扣'); await idle(); assert.deepEqual((await rows(second)).at(-1), {value: 100, m: 500, r: false}); assert.match(await text(), /滿 NT\$ 500/); await closeMember(); await wipe(); }
    // 甲送出、收回的回應還沒到就按 Esc 開乙：乙不會看到「已送出」「已收回」，清單不變。
    const neutral = '剛才關掉了「會員甲」的視窗，折扣的動作可能已經完成。請先看這位客人的折扣清單，不要直接重送。', n = (await rows(memberId)).length;
    for (const action of ['issue', 'revoke']) { await show('會員甲'); const held = hold('admin_discounts:' + action); if (action === 'issue') { await fill('20', '300', '關窗測試'); await send(); } else await page.click(sec + '.discount-row:has-text("關窗測試") >> text=收回'); await held; await esc(); await show('會員乙'); const before = await text(); await held.settled(); await note(neutral); assert.equal(await text(), before, action); assert.doesNotMatch(await all(), /已送出|已收回折扣/); await closeMember(); await wipe(); }
    assert.deepEqual((await rows(memberId)).slice(n), [{value: 20, m: 300, r: true}]);
    // 重開同一位客人：清單先是舊的，動作完成後自動更新，正在填的表單留著；成功和 503 都一樣，只有一張。
    for (const [reason, fake] of [['重開成功', null], ['重開逾時', {real: true, status: 503, error: {message: 'upstream connect error'}}]]) { await show('會員甲'); await fill('30', '400', reason); const held = hold('admin_discounts:issue', {early: true, fake}); await send(); await held; await esc(); await show('會員甲'); assert.ok(!(await text()).includes(reason)); await fill('77', '', '正在填'); await held.settled(); await note(neutral); assert.ok((await text()).includes(reason)); assert.equal(await page.inputValue(sec + '[name=value]'), '77'); assert.doesNotMatch(await all(), /已送出/); assert.equal((await q('select count(*)::int c from private.member_discounts where reason=$1', [reason]))[0].c, 1); await closeMember(); await wipe(); }
    const lost = {real: true, status: 503, error: {message: 'upstream connect error'}}, count = async reason => (await q('select count(*)::int c from private.member_discounts where reason=$1', [reason]))[0].c, listed = reason => page.locator(sec + `.discount-row:not([data-state=unsure]):has-text("${reason}")`).count(), stopped = '有剛才沒看到的折扣，這次沒有送出', same = async reason => { await fill('30', '400', reason); await send(); };
    const reloadAll = async () => { await page.reload(); await page.waitForFunction(() => window.ready); await page.locator('#customersWorkspace button:has-text("讀取"),#customersWorkspace button:has-text("重新")').first().click(); await page.waitForSelector('#customersWorkspace .member-card >> text=會員乙'); }, saved = () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('wj_discount_unseen:')).length);
    // 已經成功、正在重讀設定或清單時關窗開乙：乙不會看到「已送出」「已收回」。
    for (const action of ['issue', 'revoke']) for (const step of ['status', 'list']) { const reason = '重讀途中' + step; await show('會員甲'); await idle(); const held = hold('admin_discounts:' + step, {skip: action === 'issue' ? 1 : 0}); if (action === 'issue') await same(reason); else await page.click(sec + `.discount-row:has-text("${reason}") >> text=收回`); await held; assert.equal((await q('select revoked_at is not null r from private.member_discounts where reason=$1', [reason]))[0].r, action === 'revoke', '伺服器已經完成'); await esc(); await show('會員乙'); const before = await text(); await held.settled(); await note(neutral); assert.equal(await text(), before); assert.doesNotMatch(await all(), /已送出|已收回折扣/, action + '・' + step); await closeMember(); await wipe(); }
    // 已關掉的舊視窗晚到的查詢，不能讓「還沒確認」提早失效：再送同一張會先停下來給店主看，不會變兩張；看過之後刻意再送才是新的一張。
    for (const step of ['status', 'list']) { const reason = '舊查詢' + step, old = hold('admin_discounts:' + step); await openMember(); await old; await closeMember(); await show('會員甲'); const issue = hold('admin_discounts:issue', {fake: lost}); await same(reason); await issue; await issue.settled(); await note('不確定這張折扣有沒有送出'); assert.equal(await saved(), 1); await closeMember(); const late = hold('admin_discounts:list'); await openMember(); await late; await old.settled(); assert.equal(await saved(), 1, step + '：還沒在畫面上看到，不能清掉'); await late.settled(); await page.waitForSelector(sec + '.discount-give'); assert.equal(await listed(reason), 1); assert.equal(await saved(), 0); await same(reason); await note('已送出折扣'); assert.equal(await count(reason), 2, '看過清單後刻意再送'); await closeMember(); await wipe(); }
    // 沒收到回應後不關視窗就再按：伺服器其實有記到 → 停下來給店主看；再按一次才是新的一張。
    { const reason = '原地再按'; await show('會員甲'); const issue = hold('admin_discounts:issue', {fake: lost}); await same(reason); await issue; await issue.settled(); await note('不確定這張折扣有沒有送出'); await send(); await note(stopped); assert.equal(await count(reason), 1); assert.equal(await listed(reason), 1); assert.equal(await page.inputValue(sec + '[name=reason]'), reason, '填好的內容留著'); await send(); await note('已送出折扣'); assert.equal(await count(reason), 2); await closeMember(); await wipe(); }
    // 伺服器根本沒收到，重新整理後：提醒還在，照原樣再送會沿用同一個編號。
    { const reason = '重新整理'; await show('會員甲'); const issue = hold('admin_discounts:issue', {fake: {...lost, real: false}}); await same(reason); await issue; await issue.settled(); assert.equal(await count(reason), 0); await reloadAll(); await show('會員甲'); assert.match(await text(), /不確定[\s\S]*折 NT\$ 30[\s\S]*不會變成兩張/); assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /重新整理/, '原因不存在瀏覽器'); const id = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('wj_discount_unseen:')))).id);
      if (shots) await page.locator(sec).screenshot({path: path.join(shots, 'E13-unsure-390.png')}); for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(100); await noOverflow(); } await same(reason); await note('已送出折扣'); assert.deepEqual((await q('select id from private.member_discounts where reason=$1', [reason])).map(x => x.id), [id]); assert.equal(await saved(), 0); await closeMember(); await wipe(); }
    // 明確被拒絕（期限已過）：沒有記到，不留提醒。不送了也可以移除提醒。
    { await show('會員甲'); await fill('30', '400', '期限過了'); await page.fill(sec + '[name=expires_at]', '2020-01-01T00:00'); await send(); await note('使用期限已經過了'); assert.equal(await saved(), 0); await closeMember(); await show('會員甲'); const issue = hold('admin_discounts:issue', {fake: {...lost, real: false}}); await same('不送了'); await issue; await issue.settled(); await closeMember(); await show('會員甲'); await page.click(sec + 'text=不送了，移除提醒'.replace('text=', '>> text=')); assert.equal(await saved(), 0); assert.equal(await page.locator(sec + '[data-state=unsure]').count(), 0); await closeMember(); await wipe(); }
    // 另一個分頁：那邊送過之後，這邊的舊畫面再送同一張會先停下來；兩邊同時送，後面那個會被擋。
    { const reason = '兩個分頁'; await show('會員甲'); const tab = await actx.newPage(); tab.setDefaultTimeout(8000); tab.on('dialog', d => d.accept()); await tab.goto(base + '/harness.html'); await tab.waitForFunction(() => window.ready); await tab.locator('#customersWorkspace button:has-text("讀取"),#customersWorkspace button:has-text("重新")').first().click(); await tab.click('#customersWorkspace .member-card >> text=會員甲'); await tab.click(sec + '.discount-give > summary'); await tab.fill(sec + '[name=value]', '30'); await tab.fill(sec + '[name=min_spend]', '400'); await tab.fill(sec + '[name=reason]', reason);
      const busy = hold('admin_discounts:issue', {early: true}); await same(reason); await busy; await tab.click(sec + 'button[type=submit]'); await tab.waitForFunction(() => /另一個分頁正在送折扣/.test(document.getElementById('note').textContent)); await busy.settled(); await note('已送出折扣'); assert.equal(await count(reason), 1);
      await tab.waitForTimeout(100); await tab.click(sec + 'button[type=submit]'); await tab.waitForFunction(t => document.getElementById('note').textContent.includes(t), stopped); assert.equal(await count(reason), 1); await tab.click(sec + 'button[type=submit]'); await tab.waitForFunction(() => /已送出折扣/.test(document.getElementById('note').textContent)); assert.equal(await count(reason), 2); await tab.close(); await closeMember(); await wipe(); }
    // 店主按下送出之後、核對清單之前，自動更新才把剛成功的那一張列出來：不能當成店主看過。成功和 503 都一樣。
    for (const fake of [null, lost]) { const reason = '按下後才更新' + (fake ? '逾時' : ''); await show('會員甲'); const first = hold('admin_discounts:issue', {early: true, fake}); await same(reason); await first; await esc(); await show('會員甲'); await fill('30', '400', reason); const list = hold('admin_discounts:list'); await first.settled(); await list;
      await page.evaluate(() => { const real = crypto.subtle.digest.bind(crypto.subtle); window.__hash = null; crypto.subtle.digest = async (...a) => { await new Promise(ok => { window.__hash = ok; }); crypto.subtle.digest = real; return real(...a); }; }); await send(); await page.waitForFunction(() => window.__hash); await list.settled(); assert.equal(await listed(reason), 1); await page.evaluate(() => window.__hash()); await note(stopped); assert.equal(await count(reason), 1); await send(); await note('已送出折扣'); assert.equal(await count(reason), 2); await closeMember(); await wipe(); }
    // 雜湊失敗：不送，也不把原因留在瀏覽器。
    { await show('會員甲'); await page.evaluate(() => { const real = crypto.subtle.digest.bind(crypto.subtle); crypto.subtle.digest = async () => { crypto.subtle.digest = real; throw Error('no'); }; }); await same('私密測試文字'); await note('不能在這裡送折扣'); assert.equal(await count('私密測試文字'), 0); assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /私密/); await closeMember(); await wipe(); }
    // 瀏覽器存不進去（空間滿、不給用）：確認時先說，提醒也寫明重新整理會消失。
    for (const how of ['空間滿', '不給用']) { const reason = '存不了' + how, asked = []; const hear = d => asked.push(d.message()); await show('會員甲'); await page.evaluate(how => { window.__store = Object.getOwnPropertyDescriptor(window, 'localStorage'); const real = window.localStorage; Object.defineProperty(window, 'localStorage', {configurable: true, get() { if (how === '不給用') throw new DOMException('denied', 'SecurityError'); return {get length() { return real.length; }, key: i => real.key(i), getItem: k => real.getItem(k), removeItem: k => real.removeItem(k), setItem() { throw new DOMException('full', 'QuotaExceededError'); }}; }}); }, how); page.on('dialog', hear); const issue = hold('admin_discounts:issue', {fake: {...lost, real: false}}); await same(reason); await issue; await issue.settled(); page.off('dialog', hear); assert.match(asked.at(-1), /這個瀏覽器存不了紀錄/); await closeMember(); const none = hold('admin_discounts:list', {fake: {data: []}}); await openMember(); await none; await none.settled(); assert.match(await text(), /不確定[\s\S]*重新整理後這則提醒會消失[\s\S]*目前查無已確認的折扣/); assert.doesNotMatch(await text(), /還沒送過折扣|不會變成兩張/); await page.evaluate(() => Object.defineProperty(window, 'localStorage', window.__store)); await closeMember(); await reloadAll(); await wipe(); }
    // 沒有分頁鎖、或不給用：資料庫會核對清單就照送，兩台裝置同時送也只有一張；資料庫還沒套用就停用送出並說明。
    const lockless = how => page.evaluate(how => Object.defineProperty(navigator, 'locks', {configurable: true, value: how === '沒有' ? undefined : {request: async () => { throw new DOMException('denied', 'SecurityError'); }}}), how), unlock = () => page.evaluate(() => { delete navigator.locks; }), old = {fake: {data: {owner: true, site: null}}};
    for (const how of ['沒有', '拒絕']) { const reason = how + '分頁鎖'; await lockless(how); await show('會員甲'); const mine = hold('admin_discounts:issue', {early: true}); await same(reason); await mine; await admin('admin_discounts', 'issue', {id: crypto.randomUUID(), user_id: memberId, kind: 'fixed', value: 30, min_spend: 400, expires_at: null, reason, seen: (await q('select id from private.member_discounts where user_id=$1', [memberId])).map(x => x.id)}); await mine.settled(); await note(stopped); assert.equal(await count(reason), 1); assert.equal(await listed(reason), 1, '清單已更新'); await idle(); assert.equal(await saved(), 0); await send(); await note('已送出折扣'); assert.equal(await count(reason), 2); await closeMember();
      const status = hold('admin_discounts:status', old); await openMember(); await status; await status.settled(); await page.click(sec + '.discount-give > summary'); if (how === '沒有') { assert.equal(await page.isDisabled(sec + 'button[type=submit]'), true); assert.match(await page.innerText(sec + '.cant-issue'), /不能在這裡送折扣/); await noOverflow(); } else { const again = hold('admin_discounts:status', old); await page.fill(sec + '[name=value]', '30'); await page.fill(sec + '[name=reason]', '舊資料庫'); await send(); await note('不能在這裡送折扣'); assert.equal(await count('舊資料庫'), 0); await closeMember(); await openMember(); await again; await again.settled(); } await closeMember(); await unlock(); await wipe(); }
    // 較舊的讀取失敗晚到：較新的清單和填到一半的表單都留著。
    for (const step of ['status', 'list']) { const reason = '舊的失敗' + step; await show('會員甲'); const issue = hold('admin_discounts:issue', {early: true}); await same(reason); await issue; await esc(); const first = hold('admin_discounts:' + step, {fake: {status: 503, error: {message: 'upstream connect error'}}}); await openMember(); await first; await issue.settled(); await page.waitForSelector(sec + '.discount-give'); await fill('77', '', '正在填'); const before = await text(); assert.ok(before.includes(reason)); await first.settled(); assert.equal(await text(), before); assert.equal(await page.inputValue(sec + '[name=value]'), '77'); await closeMember(); await wipe(); }
    // 只有一次讀取而且失敗：照樣寫明讀不到。
    { const first = hold('admin_discounts:list', {fake: {status: 503, error: {message: 'upstream connect error'}}}); await openMember(); await first; await first.settled(); assert.match(await text(), /折扣資料暫時讀不到/); await closeMember(); }
    // 設定頁讀到「還沒套用」：只影響那一次，之後開會員照樣看得到折扣。
    for (const code of ['PGRST202', '42883']) { const held = hold('admin_discounts:status', {fake: {error: {code, message: 'missing'}}}); await page.click('text=讀取全館折扣設定'); await held; await held.settled(); await page.waitForSelector('text=折扣資料庫尚未套用'); await show('會員甲'); assert.match(await text(), /送折扣/); await closeMember(); }
    await stop();
  });

  await browser.close(); server.close();
  const fail = results.filter(r => r[0] === 'FAIL'); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
