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
const step = async (name, fn) => { try { await fn(); results.push(['PASS', name]); console.log('PASS', name); } catch (e) { results.push(['FAIL', name]); console.log('FAIL', name, '-', e.message.split('\n')[0]); } };

(async () => {
  const {PGlite} = await import('@electric-sql/pglite');
  const {createMembersHandler} = await import(pathToFileURL(path.join(root, 'supabase/functions/members/worker.mjs')).href);
  const db = new PGlite();
  await db.exec(fs.readFileSync(path.join(root, 'tests/checkout-fixture.sql'), 'utf8'));
  await db.exec(fs.readFileSync(path.join(root, 'supabase/review/self-checkout.sql'), 'utf8'));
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
    auth: {getUser: async t => fakeAuth.has(t) ? {data: {user: {id: fakeAuth.get(t)}}, error: null} : {data: null, error: {}}, admin: {updateUserById: async (id, {password}) => { passwords.set(id, password); return {error: null}; }}},
    rpc: async (n, a) => { try { return {data: (await q('select private.member_password_mark($1,$2,$3) data', [a.p_action, a.p_actor, a.p_user]))[0].data}; } catch (e) { return {error: {code: e.code}}; } }}});
  const styles = fs.readFileSync(path.join(root, 'admin.html'), 'utf8').match(/<style>[\s\S]*?<\/style>/)[0];
  const harness = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${styles}</head><body>
<p id="note"></p><section id="ordersWorkspace" class="card"><h2>訂單管理</h2></section><section id="customersWorkspace" class="card"><h2>客人名單</h2></section><section id="settingsWorkspace" class="card"><h2>費率與排程</h2></section>
<dialog id="orderDetailDialog"><div id="detailBody"></div><div id="detailActions"></div><button onclick="this.closest('dialog').close()">關閉</button></dialog>
<script type="module">
import {initCheckoutAdminUI} from '/checkout-admin-ui.mjs';
const post=async(url,body)=>{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return r.json()};
const client={rpc:async(fn,a)=>post('/rpc',{fn,action:a.p_action,payload:a.p_payload}),
 functions:{invoke:async(name,{body})=>post('/fn/'+name,body)},
 storage:{from:b=>({createSignedUrl:async(p,ttl)=>({data:{signedUrl:'/signed?path='+encodeURIComponent(p)+'&ttl='+ttl},error:null})})}};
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
      if (req.url === '/rpc') { if (!['admin_checkout', 'admin_members'].includes(body.fn)) return send(200, {data: null, error: {code: 'PGRST202'}}); try { return send(200, {data: await admin(body.fn, body.action, body.payload), error: null}); } catch (e) { return send(200, {data: null, error: {code: e.code, message: e.message}}); } }
      if (req.url === '/fn/members') { const r = await members(new Request('http://x/members', {method: 'POST', headers: {origin: 'http://x', authorization: 'Bearer admin.tok.en'}, body: JSON.stringify(body)})); const j = await r.json(); return send(200, r.ok ? {data: j, error: null} : {data: null, error: {message: j.error}}); }
      if (req.url === '/order') { const [o] = await q('select * from orders where id=$1', [body.id]); o.order_items = await q('select * from order_items where order_id=$1', [body.id]); return send(200, o); }
      if (req.url.startsWith('/signed')) return send(200, png, 'image/png');
      const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
      if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(404, '');
      return send(200, fs.readFileSync(file), file.endsWith('.mjs') ? 'text/javascript' : 'application/octet-stream');
    } catch (e) { send(500, {error: e.message}); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const actx = await browser.newContext({viewport: {width: 375, height: 900}, locale: 'zh-TW', timezoneId: 'Asia/Taipei'}); const page = await actx.newPage();
  page.on('dialog', d => d.accept());
  await actx.grantPermissions(['clipboard-read', 'clipboard-write'], {origin: base}); await page.goto(base + '/harness.html'); await page.waitForFunction(() => window.ready);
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
    const tab = page.locator('.checkout-panel .actions button', {hasText: '已回報待核款'}); assert.match(await tab.innerText(), /（1）/); assert.match(await tab.getAttribute('class'), /attention/);
    assert.match(await page.innerText('.checkout-panel'), new RegExp(reported.code));
    await page.click('.checkout-panel .actions button:has-text("全部自助訂單")'); await page.waitForTimeout(200);
    await page.fill('.checkout-panel input[type=search]', waiting.code.toLowerCase()); await page.press('.checkout-panel input[type=search]', 'Enter'); await page.waitForTimeout(300);
    const rows = await page.$$eval('.checkout-panel .checkout-row strong', r => r.map(x => x.textContent)); assert.deepEqual(rows, [waiting.code]);
    await noOverflow(); if (shots) await page.screenshot({path: path.join(shots, 'A3-orders-375.png'), fullPage: true});
  });
  await step('A4 訂單詳情：聯絡資料、付款方式、回報、截圖（5 分鐘連結）、同意條款時間', async () => {
    await page.fill('.checkout-panel input[type=search]', reported.code); await page.press('.checkout-panel input[type=search]', 'Enter'); await page.waitForTimeout(300);
    await page.click('.checkout-panel .checkout-row button'); await page.waitForSelector('#orderDetailDialog[open] .checkout-detail');
    const t = await page.innerText('#orderDetailDialog');
    for (const re of [/LINE ID\s*id-回報客人/, /Email\s*回報客人@example\.com/, /付款方式\s*台幣轉帳/, /回報金額\s*NT\$ 80/, /帳號末五碼\s*12345/, /同意條款\s*版本 2026-12-01，\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}（台灣時間）/]) assert.match(t, re);
    const src = await page.getAttribute('.proof-thumbs img', 'src'); assert.match(src, /ttl=300/); assert.match(src, new RegExp(reported.id));
    assert.match(t, /已核對收款與成本，標記待人工交付/);
    if (shots) await page.screenshot({path: path.join(shots, 'A4-detail-375.png'), fullPage: true});
    await page.click('#orderDetailDialog >> text=關閉');
  });
  await step('A5 會員：列表沒有密碼、查看會員訂單、重設臨時密碼只顯示一次', async () => {
    await page.click('text=讀取會員'); await page.waitForSelector('.members-panel .checkout-row');
    const t = await page.innerText('.members-panel'); assert.match(t, /會員甲（member-line）/); assert.match(t, /member@example\.com/); assert.doesNotMatch(t, /密碼：|password/i);
    await page.click('.members-panel button:has-text("查看訂單")'); await page.waitForSelector(`.members-panel button:has-text("${mine.code}")`);
    await page.click('.members-panel button:has-text("重設臨時密碼")'); await page.waitForSelector('dialog.temp-password[open]');
    const shown = await page.innerText('dialog.temp-password code'); assert.equal(shown.length, 14); assert.equal(passwords.get(memberId), shown, 'the shown password is what Auth received');
    assert.equal((await q('select must_change_password m from customer_accounts where user_id=$1', [memberId]))[0].m, true);
    assert.equal(JSON.stringify(await q('select * from audit_logs')).includes(shown), false, 'not stored');
    if (shots) await page.screenshot({path: path.join(shots, 'A5-temp-password-375.png')});
    await page.click('dialog.temp-password >> text=關閉'); assert.equal(await page.$('dialog.temp-password'), null, 'removed from the page');
    assert.equal((await page.content()).includes(shown), false, 'gone after closing');
    assert.match(await page.innerText('.members-panel'), /待客人改密碼/);
  });
  await step('A7 8591：待開賣場醒目、詳情有會員編號；按「已開專屬賣場」開始 24 小時並跳出可複製的 LINE 訊息；客人同步看到', async () => {
    const o8 = await api('create', {...order('八五九一客人'), payment_method: 'p8591', p8591_member: '7654321'}, 'd'.repeat(64));
    await page.fill('.checkout-panel input[type=search]', ''); await page.press('.checkout-panel input[type=search]', 'Enter'); await page.waitForTimeout(300);
    const tab = page.locator('.checkout-panel .actions button', {hasText: '待開賣場'}); assert.match(await tab.innerText(), /（1）/); assert.match(await tab.getAttribute('class'), /attention/);
    await tab.click(); await page.waitForTimeout(300);
    const row = await page.innerText('.checkout-panel .checkout-row'); assert.match(row, /8591 No\. 7654321/); assert.match(row, /待開賣場（請於 \d{2}\/\d{2} \d{2}:\d{2} 前開立）/);
    await page.click('.checkout-panel .checkout-row button'); await page.waitForSelector('#orderDetailDialog[open] .checkout-detail');
    const t = await page.innerText('#orderDetailDialog'); assert.match(t, /8591 會員編號\s*No\. 7654321/); assert.match(t, /8591 賣場\s*待開賣場/);
    assert.match(t, /商品小計\s*NT\$ 80\s*8591 手續費（6%，最低 6 元，買家負擔）\s*NT\$ 6\s*8591 應付金額\s*NT\$ 86/, 'three amount lines'); assert.doesNotMatch(t, /編號位數異常/, '7 digits are normal');
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150); await noOverflow();
      const narrow = await page.$$eval('#orderDetailDialog .checkout-detail dd', ds => ds.filter(d => d.getBoundingClientRect().width < 110).map(d => d.textContent.slice(0, 12))); assert.deepEqual(narrow, [], width + 'px: values squeezed');
      if (shots) await page.screenshot({path: path.join(shots, `A7-8591-detail-${width}.png`)}); }
    await page.click('#orderDetailDialog button:has-text("已開專屬賣場")'); await page.waitForSelector('dialog.line-message[open]');
    const until = (await api('lookup', {id: o8.id}, 'd'.repeat(64))).p8591.store_until; assert.ok(Math.abs(new Date(until) - Date.now() - 24 * 3600e3) < 60e3, '24-hour hold');
    assert.match(await page.innerText('dialog.line-message .line-amount'), /^8591 開立金額：NT\$ 86（商品小計 NT\$ 80＋8591 手續費 NT\$ 6）$/);
    const msg = await page.innerText('dialog.line-message'); assert.match(msg, new RegExp(`您好，您的訂單 ${o8.code} 已在 8591 開立專屬賣場，應付金額 NT\\$ 86（商品小計 NT\\$ 80＋8591 手續費 NT\\$ 6），請於 \\d{2}/\\d{2} \\d{2}:\\d{2} 前完成購買，謝謝！`)); assert.match(msg, new RegExp(`Hello, your order ${o8.code} now has a private listing on 8591`));
    await page.click('dialog.line-message button:has-text("複製中文訊息")'); assert.match(await page.evaluate(() => navigator.clipboard.readText()), new RegExp('^您好，您的訂單 ' + o8.code));
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150); if (shots) await page.screenshot({path: path.join(shots, `A7-8591-line-message-${width}.png`)}); }
    await page.click('dialog.line-message >> text=關閉'); assert.match(await page.innerText('#orderDetailDialog'), /8591 賣場\s*已開/);
    await page.click('#orderDetailDialog >> text=關閉'); await page.setViewportSize({width: 375, height: 900});
  });
  await step('A8 8591 編號位數異常（5 位數）：清單與詳情都標示「編號位數異常，請核對」', async () => {
    const odd = await api('create', {...order('位數客人'), payment_method: 'p8591', p8591_member: '12345'}, 'e'.repeat(64));
    await page.fill('.checkout-panel input[type=search]', odd.code); await page.press('.checkout-panel input[type=search]', 'Enter'); await page.waitForTimeout(300);
    assert.match(await page.innerText('.checkout-panel .checkout-row'), /8591 No\. 12345（位數異常）/);
    await page.click('.checkout-panel .checkout-row button'); await page.waitForSelector('#orderDetailDialog[open] .checkout-detail');
    assert.match(await page.innerText('#orderDetailDialog .digits-warning'), /^編號位數異常，請核對：No\. 12345 是 5 位數/);
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150); await noOverflow(); if (shots) await page.screenshot({path: path.join(shots, `A8-8591-digits-${width}.png`)}); }
    await page.click('#orderDetailDialog >> text=關閉'); await page.setViewportSize({width: 375, height: 900});
  });
  await step('A6 桌機 1280px：無橫向捲動', async () => { await page.setViewportSize({width: 1280, height: 900}); await page.waitForTimeout(150); await noOverflow(); if (shots) await page.screenshot({path: path.join(shots, 'A6-admin-1280.png'), fullPage: true}); });

  await browser.close(); server.close();
  const fail = results.filter(r => r[0] === 'FAIL'); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
