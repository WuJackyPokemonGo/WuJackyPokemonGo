// Local self-checkout acceptance run. Everything is isolated: an in-memory PostgreSQL (PGlite) loaded
// with the test fixture and the review SQL, fake products, a fake bank, a stubbed CAPTCHA, and the real
// checkout page served from this checkout. Network calls to the production Supabase project are
// intercepted and answered locally, so nothing reaches production.
//
// Usage: node scripts/checkout-acceptance.cjs [screenshotDir]
const http = require('http'), fs = require('fs'), path = require('path'), {pathToFileURL} = require('url');
const {chromium, devices} = require('playwright');
const assert = require('assert/strict');

const root = path.resolve(__dirname, '..');
const shots = process.argv[2] || null;
const PROD = 'https://wlrwlqchlxehlvkyesnj.supabase.co';
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const P = {
  normal: '10000000-0000-4000-8000-000000000001',   // NT$500, stock 3
  last: '10000000-0000-4000-8000-000000000002',     // NT$300, stock 1 (race target)
  inquiry: '10000000-0000-4000-8000-000000000003',  // price on inquiry
  unknown: '10000000-0000-4000-8000-000000000004',  // no inventory row: unknown stock
  reprice: '10000000-0000-4000-8000-000000000005',  // NT$200 then changed to 250
  cancel: '10000000-0000-4000-8000-000000000006',   // NT$100, stock 2
  expire: '10000000-0000-4000-8000-000000000007',   // NT$150, stock 1
};
const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push(['PASS', name]); console.log('PASS', name); }
  catch (e) { results.push(['FAIL', name, e.message]); console.log('FAIL', name, '-', e.message.split('\n')[0]); }
};

(async () => {
  const {PGlite} = await import('@electric-sql/pglite');
  const {createCheckoutHandler} = await import(pathToFileURL(path.join(root, 'supabase/functions/self-checkout/worker.mjs')).href);
  const db = new PGlite();
  await db.exec(fs.readFileSync(path.join(root, 'tests/checkout-fixture.sql'), 'utf8'));
  await db.exec(fs.readFileSync(path.join(root, 'supabase/review/self-checkout.sql'), 'utf8'));
  const q = async (s, a = []) => (await db.query(s, a)).rows;

  // Fake catalogue: clearly marked test products only.
  const add = async (id, sku, name, price, stock, extra = {}) => {
    await q(`insert into products(id,sku,name_zh,name_en,public_price_twd,price_is_inquiry) values($1,$2,$3,$4,$5,$6)`,
      [id, sku, name, name + ' (TEST)', price, !!extra.inquiry]);
    if (stock !== null) await q('insert into inventory_balances values($1,$2,now())', [id, stock]);
    await q('insert into inventory_valuations values($1,10)', [id]);
  };
  await add(P.normal, 'TEST-1', '測試商品 A', 500, 3);
  await add(P.last, 'TEST-2', '測試商品 最後一件', 300, 1);
  await add(P.inquiry, 'TEST-3', '測試商品 詢價', null, 2, {inquiry: true});
  await add(P.unknown, 'TEST-4', '測試商品 未知庫存', 400, null);
  await add(P.reprice, 'TEST-5', '測試商品 會改價', 200, 2);
  await add(P.cancel, 'TEST-6', '測試商品 取消用', 100, 2);
  await add(P.expire, 'TEST-7', '測試商品 逾期用', 150, 1);

  // Owner settings: fake bank, CAPTCHA "site key" placeholder. Never real data.
  await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`);
  const admin = async (action, payload = {}) => (await q('select private.admin_checkout($1,$2::jsonb) data', [action, JSON.stringify(payload)]))[0].data;
  let settings = await admin('settings');
  settings = await admin('save_settings', {version: settings.version, config: {...settings.config, enabled: true,
    bank_name: '測試銀行（假資料）', bank_code: '000', bank_account: '0000012345', account_name: '測試戶名（假資料）',
    turnstile_site_key: 'local_test_site_key'}});
  const cfg = settings.config;

  // Supabase client stand-in for the Edge Function: same rpc() contract, backed by the local database.
  const client = {rpc: async (_name, {p_action, p_payload, p_secret}) => {
    try { return {data: (await q('select private.self_checkout($1,$2::jsonb,$3) data', [p_action, JSON.stringify(p_payload), p_secret]))[0].data, error: null}; }
    catch (e) { return {data: null, error: {code: e.code, message: e.message}}; }
  }};
  const server = http.createServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const handler = createCheckoutHandler({client, origins: [origin], turnstileSecret: 'local-secret', turnstileHostname: '127.0.0.1',
    fetcher: async () => new Response(JSON.stringify({success: true, hostname: '127.0.0.1', action: 'checkout'}))});
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg'};
  server.on('request', (req, res) => {
    const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {'content-type': types[path.extname(file)] || 'application/octet-stream'}); fs.createReadStream(file).pipe(res);
  });
  // Calls the real handler the way the browser would (origin header, JSON body).
  const callFn = async (body, ip = '203.0.113.1') => {
    const res = await handler(new Request(origin + '/fn', {method: 'POST', headers: {origin, 'content-type': 'application/json', 'x-forwarded-for': ip}, body: JSON.stringify(body)}));
    return {status: res.status, body: await res.json().catch(() => null)};
  };

  const browser = await chromium.launch();
  const iphone = devices['iPhone 13'];
  const newPage = async (cart) => {
    const ctx = await browser.newContext({...iphone, locale: 'zh-TW', timezoneId: 'Asia/Taipei'});
    await ctx.route(PROD + '/**', async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.pathname.endsWith('/rpc/storefront_catalog')) {
        const {p_offset, p_limit} = JSON.parse(req.postData() || '{}');
        const rows = (await q('select p from private.storefront_catalog($1,$2) p', [p_offset ?? 0, p_limit ?? 100])).map(r => r.p);
        return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(rows)});
      }
      if (url.pathname.endsWith('/functions/v1/self-checkout')) {
        if (req.method() === 'OPTIONS') return route.fulfill({status: 200, headers: {'access-control-allow-origin': origin, 'access-control-allow-headers': 'content-type,apikey,authorization', 'access-control-allow-methods': 'POST,OPTIONS'}});
        const r = await callFn(JSON.parse(req.postData()));
        return route.fulfill({status: r.status, contentType: 'application/json', headers: {'access-control-allow-origin': origin}, body: JSON.stringify(r.body)});
      }
      return route.fulfill({status: 404, body: '{}'}); // analytics and anything else: never leaves the sandbox
    });
    await ctx.route('https://challenges.cloudflare.com/**', route => route.fulfill({contentType: 'text/javascript',
      body: "window.turnstile={render:(el,o)=>{setTimeout(()=>o.callback('local-test-token'),50);return 'w1'},reset:()=>{},remove:()=>{}};"}));
    const page = await ctx.newPage();
    if (cart) { await page.goto(origin + '/shop.html'); await page.evaluate(c => localStorage.setItem('wj_live_inquiry_cart_v1', JSON.stringify(c)), cart); }
    return page;
  };
  const shot = async (page, name) => { if (shots) await page.screenshot({path: path.join(shots, name + '.png'), fullPage: true}); };
  const fill = async (page, contact) => {
    await page.fill('input[name=name]', '測試買家');
    await page.selectOption('select[name=contact_channel]', 'email');
    await page.fill('input[name=contact]', contact);
    await page.check('input[name=accepted_terms]');
  };
  const held = async id => Number((await q('select private.checkout_held($1) n', [id]))[0].n);
  const stock = async id => (await q('select quantity_on_hand n from inventory_balances where product_id=$1', [id]))[0]?.n;
  const noOverflow = async page => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'horizontal scroll');

  let code, orderId;
  await step('1 正常下單：手機上送出後同頁看到訂單、金額、匯款資料、查詢碼', async () => {
    const page = await newPage([{id: P.normal, qty: 2}]);
    await page.goto(origin + '/checkout.html');
    await page.waitForSelector('#items >> text=測試商品 A');
    await fill(page, 'buyer1@example.com');
    await page.waitForFunction(() => !document.querySelector('#submit').disabled, null, {timeout: 10000});
    await shot(page, '01-form');
    await page.click('#submit');
    await page.waitForFunction(() => document.querySelector('#privateCode')?.value?.includes('.'), null, {timeout: 15000});
    code = await page.inputValue('#privateCode'); orderId = code.split('.')[0];
    const summary = await page.innerText('#orderSummary'), bank = await page.innerText('#bankInfo');
    assert.match(summary, /1,?000/, 'total 1000 shown'); assert.match(bank, /0000012345/, 'bank account shown');
    assert.match(summary, /剩約 \d+ 分鐘/, 'countdown shown');
    const copies = await page.$$eval('#bankInfo button.copy', b => b.map(x => x.getAttribute('aria-label')));
    assert.equal(copies.length, 3, 'copy buttons for amount, bank code, account: ' + copies.join(','));
    const h = await page.$$eval('#bankInfo button.copy', b => Math.min(...b.map(x => x.getBoundingClientRect().height)));
    assert.ok(h >= 44, 'copy buttons at least 44px');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {origin});
    await page.click('#bankInfo button.copy >> nth=2');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '0000012345', 'account copied');
    assert.equal(await held(P.normal), 2, 'two units held');
    await noOverflow(page); await shot(page, '02-order-created');
    for (const width of [320, 375, 390, 430, 1280]) {   // no page-wide horizontal scroll, buttons not squeezed
      await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150);
      await noOverflow(page);
      const tight = await page.$$eval('#result button', bs => bs.filter(b => b.offsetParent && (b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().height < 40)).map(b => b.textContent));
      assert.deepEqual(tight, [], width + 'px squeezed buttons');
    }
    await page.context().close();
  });
  await step('2 離開後用查詢碼查回同一筆（新的瀏覽器、沒有本機紀錄）', async () => {
    const page = await newPage();
    await page.goto(origin + '/checkout.html');
    await page.fill('#lookupCode', code); await page.click('#lookup');
    await page.waitForFunction(id => document.querySelector('#privateCode')?.value?.startsWith(id), orderId, {timeout: 15000});
    assert.match(await page.innerText('#orderSummary'), /1,?000/);
    await page.context().close();
  });
  await step('3 匯款回報：顯示待人工核款，資料庫不記為已收款', async () => {
    const page = await newPage();
    await page.goto(origin + '/checkout.html');
    await page.fill('#lookupCode', code); await page.click('#lookup');
    await page.waitForSelector('#paymentForm input[name=amount]');
    const taipei = offsetMin => new Date(Date.now() + 8 * 3600e3 + offsetMin * 60e3).toISOString().slice(0, 16);
    await page.fill('input[name=amount]', '1000'); await page.fill('input[name=last_five]', '12345');
    // A transfer time hours in the future must be refused with a clear message.
    await page.fill('input[name=paid_at]', taipei(180));
    await page.click('#report'); await page.waitForTimeout(800);
    assert.equal((await q(`select value->'payment_report' r from app_settings where key=$1`, ['checkout_order:' + orderId]))[0].r, null, 'future time not stored');
    const futureMsg = await page.innerText('#message');
    assert.match(futureMsg, /匯款時間不能晚於現在/, 'specific message for a future transfer time');
    await shot(page, '03a-future-time');
    await page.fill('input[name=paid_at]', taipei(0));
    await page.click('#report');
    await page.waitForFunction(id => true, orderId); await page.waitForTimeout(1000);
    const meta = (await q(`select value from app_settings where key=$1`, ['checkout_order:' + orderId]))[0].value;
    assert.ok(meta.payment_report, 'report stored');
    assert.match(await page.innerText('main'), /核|review/i, 'pending review wording');
    assert.equal((await q('select received_amount_twd n from orders where id=$1', [orderId]))[0].n, 0, 'not counted as received');
    console.log('   future-time message:', futureMsg.replace(/\s+/g, ' ').slice(0, 80));
    await noOverflow(page); await shot(page, '03-reported'); await page.context().close();
  });
  await step('4 已回報後買家不能自行取消', async () => {
    const r = await callFn({action: 'cancel', payload: {id: orderId}, secret: code.split('.')[1]});
    assert.notEqual(r.status, 200, 'cancel after report must fail');
  });
  await step('5 後台核款：金額不符擋下，全額入帳才可標待交付；交付扣庫只扣一次', async () => {
    const version = async () => (await q('select updated_at from orders where id=$1', [orderId]))[0].updated_at;
    await q('update orders set received_amount_twd=600 where id=$1', [orderId]);           // partial payment
    await assert.rejects(admin('ready', {id: orderId, version: (await version()).toISOString()}), /payment/i);
    await q('update orders set received_amount_twd=1000 where id=$1', [orderId]);
    await admin('ready', {id: orderId, version: (await version()).toISOString()});
    assert.equal((await q('select status from orders where id=$1', [orderId]))[0].status, 'arrived_for_check');
    const key = '20000000-0000-4000-8000-000000000001';
    await q('select public.admin_complete_order_and_deduct_stock($1,$2)', [orderId, key]);
    await q('select public.admin_complete_order_and_deduct_stock($1,$2)', [orderId, key]);  // double click
    assert.equal(await stock(P.normal), 1, 'stock 3 - 2 = 1, deducted once');
    assert.equal(await held(P.normal), 0, 'no longer held after completion');
  });
  await step('6 買家查單看到最新狀態', async () => {
    const r = await callFn({action: 'lookup', payload: {id: orderId}, secret: code.split('.')[1]});
    assert.equal(r.status, 200); assert.equal(r.body.data.status, 'completed');
  });
  await step('7 未付款可取消，庫存立即釋放', async () => {
    const page = await newPage([{id: P.cancel, qty: 1}]);
    await page.goto(origin + '/checkout.html'); await page.waitForSelector('#items >> text=取消用');
    await fill(page, 'buyer2@example.com');
    await page.waitForFunction(() => !document.querySelector('#submit').disabled);
    await page.click('#submit');
    await page.waitForFunction(() => document.querySelector('#privateCode')?.value?.includes('.'), null, {timeout: 15000});
    assert.equal(await held(P.cancel), 1);
    page.once('dialog', d => d.accept());
    await page.click('#cancelOrder'); await page.waitForTimeout(1000);
    assert.equal(await held(P.cancel), 0, 'released after cancel');
    assert.equal((await q("select status from orders where id=$1", [(await page.inputValue('#privateCode')).split('.')[0]]))[0].status, 'cancelled');
    await shot(page, '04-cancelled'); await page.context().close();
  });
  await step('8 保留到期未付款：自動釋放庫存，買家看得到已逾期', async () => {
    const id = crypto.randomUUID(), secret = 'b'.repeat(64);
    const r = await callFn({action: 'create', captcha: 'local-test-token', secret, payload: {request_id: id, name: '測試', contact: 'buyer3@example.com', contact_channel: 'email', note: '', accepted_terms: true, terms_version: cfg.terms_version, items: [{id: P.expire, qty: 1, expected_price: 150}]}}, '203.0.113.3');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(await held(P.expire), 1);
    await q(`update app_settings set value=jsonb_set(value,'{hold_until}',to_jsonb((now()-interval '1 minute')::text)) where key=$1`, ['checkout_order:' + id]);
    assert.equal(await held(P.expire), 0, 'released after hold time');
    const l = await callFn({action: 'lookup', payload: {id}, secret}, '203.0.113.3');
    assert.match(JSON.stringify(l.body), /expired/i, 'lookup reports expiry');
  });
  await step('9 同一筆下單重送：只成立一筆、只保留一次', async () => {
    const id = crypto.randomUUID(), secret = 'c'.repeat(64);
    const body = {action: 'create', captcha: 'local-test-token', secret, payload: {request_id: id, name: '測試', contact: 'buyer4@example.com', contact_channel: 'email', note: '', accepted_terms: true, terms_version: cfg.terms_version, items: [{id: P.cancel, qty: 1, expected_price: 100}]}};
    const [a, b] = [await callFn(body, '203.0.113.4'), await callFn(body, '203.0.113.4')];
    assert.equal(a.status, 200); assert.equal(b.status, 200); assert.equal(a.body.data.id, b.body.data.id);
    assert.equal((await q("select count(*)::int n from app_settings where key=$1", ['checkout_order:' + id]))[0].n, 1);
    assert.equal(await held(P.cancel), 1);
  });
  await step('10 多人搶最後一件：5 人同時下單只有 1 人成功', async () => {
    const tries = await Promise.all([1, 2, 3, 4, 5].map(n => callFn({action: 'create', captcha: 'local-test-token', secret: String(n).repeat(64),
      payload: {request_id: crypto.randomUUID(), name: '搶購' + n, contact: `race${n}@example.com`, contact_channel: 'email', note: '', accepted_terms: true, terms_version: cfg.terms_version, items: [{id: P.last, qty: 1, expected_price: 300}]}}, '203.0.113.1' + n)));
    assert.equal(tries.filter(t => t.status === 200).length, 1, tries.map(t => t.status).join(','));
    assert.equal(await held(P.last), 1);
  });
  await step('11 下單途中改價：擋下並請買家重新整理，不用舊價格成立', async () => {
    const page = await newPage([{id: P.reprice, qty: 1}]);
    await page.goto(origin + '/checkout.html'); await page.waitForSelector('#items >> text=會改價');
    await fill(page, 'buyer5@example.com');
    await page.waitForFunction(() => !document.querySelector('#submit').disabled);
    await q('update products set public_price_twd=250 where id=$1', [P.reprice]);
    await page.click('#submit'); await page.waitForTimeout(1500);
    assert.equal(await held(P.reprice), 0, 'no order at old price');
    assert.match(await page.innerText('#message'), /價格|price/i, 'tells buyer the price changed');
    await shot(page, '05-price-changed'); await page.context().close();
  });
  await step('12 詢價商品與未知庫存商品：不能自助下單，顯示需先詢問', async () => {
    for (const id of [P.inquiry, P.unknown]) {
      const page = await newPage([{id, qty: 1}]);
      await page.goto(origin + '/checkout.html'); await page.waitForTimeout(1500);
      await fill(page, 'buyer6@example.com'); await page.waitForTimeout(300);
      const disabled = await page.evaluate(() => document.querySelector('#submit').disabled);
      if (!disabled) { await page.click('#submit'); await page.waitForTimeout(1000); }
      assert.equal(await held(id), 0, 'nothing reserved');
      assert.match(await page.innerText('main'), /詢問|洽詢|inquir|confirm/i, 'asks to inquire');
      if (id === P.unknown) await shot(page, '06-inquiry-only');
      await page.context().close();
    }
  });
  await step('13 自助下單關閉：不接新單，但既有訂單仍可用查詢碼查', async () => {
    let s = await admin('settings');
    await admin('save_settings', {version: s.version, config: {...s.config, enabled: false}});
    const r = await callFn({action: 'create', captcha: 'local-test-token', secret: 'd'.repeat(64), payload: {request_id: crypto.randomUUID(), name: '測試', contact: 'buyer7@example.com', contact_channel: 'email', note: '', accepted_terms: true, terms_version: cfg.terms_version, items: [{id: P.cancel, qty: 1, expected_price: 100}]}}, '203.0.113.7');
    assert.equal(r.status, 503); assert.equal(r.body.error, 'closed');
    const l = await callFn({action: 'lookup', payload: {id: orderId}, secret: code.split('.')[1]}, '203.0.113.7');
    assert.equal(l.status, 200, 'existing order still visible');
    s = await admin('settings'); await admin('save_settings', {version: s.version, config: {...s.config, enabled: true}});
  });
  await step('14 錯的查詢碼看不到別人的訂單', async () => {
    const l = await callFn({action: 'lookup', payload: {id: orderId}, secret: 'e'.repeat(64)}, '203.0.113.8');
    assert.equal(l.status, 404);
  });

  await browser.close(); server.close();
  const fail = results.filter(r => r[0] === 'FAIL');
  console.log(`\n${results.length - fail.length}/${results.length} passed`);
  process.exit(fail.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
