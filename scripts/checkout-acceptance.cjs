// Local self-checkout acceptance run. Everything is isolated: an in-memory PostgreSQL (PGlite) loaded
// with the test fixture and the review SQL, fake products, fake payment details, a stubbed CAPTCHA, and
// the real checkout page served from this checkout. Network calls to the production Supabase project
// are intercepted and answered locally, so nothing reaches production.
//
// Usage: node scripts/checkout-acceptance.cjs [screenshotDir]
// The steps run as five parallel groups, each with its own database, server and browser (2 minutes at most).
// GROUP=order|payment|rules|members runs one group; ROOT=<checkout dir> checks another version of the site.
const http = require('http'), fs = require('fs'), path = require('path'), {pathToFileURL} = require('url');
const {chromium, devices} = require('playwright');
const assert = require('assert/strict');

const root = path.resolve(process.env.ROOT || path.resolve(__dirname, '..'));
const shots = process.argv[2] || null;
// Steps in one group may depend on earlier ones (order 2 -> 2b, 3 -> 4 -> 5 -> 14, 15, 16; members 19 -> 20 -> 21).
const GROUPS = {order: ['1', '2', '2b', '3', '4', '5', '14', '15', '16'], payment: ['4b', '6', '6a', '7', '8'], rules: ['6b', '9', '10', '11', '12', '13', '17'], members: ['18', '19', '20', '21', '22'], discounts: ['D1', 'D2', 'D3', 'D4', 'D5', 'D6']};
const TOTAL = Object.values(GROUPS).flat().length, group = process.env.GROUP || '';
if (group && !GROUPS[group]) throw new Error('GROUP must be one of ' + Object.keys(GROUPS).join(', '));
// Local pages (127.0.0.1) use the test project (site-config.mjs); intercept that, never production.
const PROD = 'https://qhebuuydevjgpjhqeoxm.supabase.co';
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const P = {
  normal: '10000000-0000-4000-8000-000000000001',   // NT$500, stock 3
  last: '10000000-0000-4000-8000-000000000002',     // NT$300, stock 1 (race target)
  inquiry: '10000000-0000-4000-8000-000000000003',  // price on inquiry
  unknown: '10000000-0000-4000-8000-000000000004',  // no inventory row: unknown stock
  reprice: '10000000-0000-4000-8000-000000000005',  // NT$200 then changed to 250
  cancel: '10000000-0000-4000-8000-000000000006',   // NT$100, stock 5
  expire: '10000000-0000-4000-8000-000000000007',   // NT$150, stock 1
  methods: '10000000-0000-4000-8000-000000000008',  // NT$120, stock 50 (one order per payment method)
};
const results = [];
const step = async (name, fn) => {
  const number = name.split(' ')[0];
  if (!Object.values(GROUPS).flat().includes(number)) throw new Error('step not in any group: ' + name);
  if (!GROUPS[group].includes(number)) return;
  try { await fn(); results.push(['PASS', name]); console.log('PASS', name); }
  catch (e) { results.push(['FAIL', name, e.message]); console.log('FAIL', name, '-', e.message.split('\n').filter(l => l.trim()).slice(0, 14).join(' | ')); }
};

// Without GROUP: run every group in its own process and add up the results. A missing step counts as a failure.
const runAll = async () => {
  const {spawn} = require('child_process');
  const runs = await Promise.all(Object.keys(GROUPS).map(name => new Promise(done => {
    const child = spawn(process.execPath, [__filename, ...process.argv.slice(2)], {env: {...process.env, GROUP: name}, timeout: 120000});
    let out = ''; child.stdout.on('data', d => out += d); child.stderr.on('data', d => out += d);
    child.on('close', code => { console.log(`== ${name}\n${out.trimEnd()}`); done({out, code}); });
  })));
  const passed = runs.reduce((n, r) => n + (r.out.match(/^PASS /gm) || []).length, 0);
  console.log(`\nall groups: ${passed}/${TOTAL} passed`);
  process.exit(passed === TOTAL && runs.every(r => r.code === 0) ? 0 : 1);
};

if (!group) runAll();
else (async () => {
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
  await add(P.cancel, 'TEST-6', '測試商品 取消用', 100, 5);
  await add(P.expire, 'TEST-7', '測試商品 逾期用', 150, 1);
  await add(P.methods, 'TEST-8', '測試商品 付款方式', 120, 50);

  // Owner settings: fake payment details for all four Taiwan methods, CAPTCHA placeholder. Never real data.
  await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`);
  const admin = async (action, payload = {}) => (await q('select private.admin_checkout($1,$2::jsonb) data', [action, JSON.stringify(payload)]))[0].data;
  const setConfig = async patch => { const s = await admin('settings'); return (await admin('save_settings', {version: s.version, config: {...s.config, ...patch}})).config; };
  const fakeBank = {bank_name: '測試銀行（假資料）', bank_code: '000', bank_account: '0000012345', account_name: '測試戶名（假資料）'};
  const cfg = await setConfig({enabled: true, allow_guest_checkout: true, turnstile_site_key: 'local_test_site_key', payment_methods: {
    bank: fakeBank, cardless: {...fakeBank, bank_account: '0000067890'},
    p8591: {enabled: true, fee_percent: 6, min_fee: 6},
    linepay: {linepay_id: 'fake.collector', linepay_name: '測試代收人'}}});

  // Stand-in for Supabase Auth: users live in the local auth.users table (the signup trigger creates
  // the member row); passwords stay in this harness's memory only; tokens look like JWTs.
  const fakeAuth = {passwords: new Map(), tokens: new Map()};
  const issue = uid => { const t = 'fake.' + crypto.randomUUID().replace(/-/g, '') + '.sig'; fakeAuth.tokens.set(t, uid); return t; };
  const adminToken = issue(ADMIN);
  const authApi = {
    getUser: async t => fakeAuth.tokens.has(t) ? {data: {user: {id: fakeAuth.tokens.get(t)}}, error: null} : {data: null, error: {message: 'invalid'}},
    // The members function asks for enrolled second factors (13cd0dbf); nobody has one in this run.
    admin: {mfa: {listFactors: async () => ({data: {factors: []}, error: null})}, updateUserById: async (id, {password}) => { for (const [email, v] of fakeAuth.passwords) if (v.id === id) fakeAuth.passwords.set(email, {...v, password}); return {error: null}; }},
  };
  const asMember = async (uid, sql, args = []) => { await db.exec(`select set_config('request.jwt.claim.sub','${uid}',false)`); await db.exec('set role authenticated'); try { return await q(sql, args); } finally { await db.exec('reset role'); await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`); } };
  // Supabase client stand-in for the Edge Functions: same rpc()/auth contract, backed by the local database.
  // Storage stand-in: files go to the local storage.objects table, so the database sees them.
  const storageApi = {from: bucket => ({
    upload: async (name, data, {contentType}) => { try { await q('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)', [bucket, name, JSON.stringify({mimetype: contentType, size: data.length})]); return {error: null}; } catch (e) { return {error: {message: e.message}}; } },
    remove: async names => { await q('delete from storage.objects where bucket_id=$1 and name=any($2)', [bucket, names]); return {error: null}; },
  })};
  const client = {auth: authApi, storage: storageApi, rpc: async (name, args) => {
    try {
      if (name === 'member_password_mark') return {data: (await q('select private.member_password_mark($1,$2,$3) data', [args.p_action, args.p_actor, args.p_user]))[0].data, error: null};
      return {data: (await q('select private.self_checkout($1,$2::jsonb,$3) data', [args.p_action, JSON.stringify(args.p_payload), args.p_secret]))[0].data, error: null};
    } catch (e) { if (process.env.DEBUG_RPC) console.log('  rpc error', args.p_action, e.code, e.message); return {data: null, error: {code: e.code, message: e.message}}; }
  }};
  const server = http.createServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const {createMembersHandler} = await import(pathToFileURL(path.join(root, 'supabase/functions/members/worker.mjs')).href);
  const membersHandler = createMembersHandler({client, origins: [origin]});
  const handler = createCheckoutHandler({client, origins: [origin], turnstileSecret: 'local-secret', turnstileHostname: '127.0.0.1',
    fetcher: async () => new Response(JSON.stringify({success: true, hostname: '127.0.0.1', action: 'checkout'}))});
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg'};
  server.on('request', (req, res) => {
    const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {'content-type': types[path.extname(file)] || 'application/octet-stream'}); fs.createReadStream(file).pipe(res);
  });
  // Calls the real handler the way the browser would (origin header, JSON body). Each IP is its own buyer.
  let ipSeq = 0;
  const callFn = async (body, ip = '203.0.113.' + (++ipSeq % 250), authorization) => {
    const res = await handler(new Request(origin + '/fn', {method: 'POST', headers: {origin, 'content-type': 'application/json', 'x-forwarded-for': ip, ...(authorization ? {authorization} : {})}, body: JSON.stringify(body)}));
    return {status: res.status, body: await res.json().catch(() => null)};
  };
  const apiOrder = (over = {}) => ({request_id: crypto.randomUUID(), line_id: 'fake-line', line_name: '測試買家', email: `b${Math.random().toString(36).slice(2, 8)}@example.com`, fb_name: '', note: '', payment_method: 'bank', accepted_terms: true, terms_version: cfg.terms_version, items: [{id: P.cancel, qty: 1, expected_price: 100}], ...over});

  const browser = await chromium.launch();
  const iphone = devices['iPhone 13'];
  let pageIp = 0;
  const newPage = async (cart, {lang = 'zh', start = '/checkout.html'} = {}) => {
    const ctx = await browser.newContext({...iphone, locale: lang === 'zh' ? 'zh-TW' : 'en-US', timezoneId: 'Asia/Taipei'});
    ctx.setDefaultTimeout(10000);
    const ip = '198.51.100.' + (++pageIp);
    await ctx.route(PROD + '/**', async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.pathname.endsWith('/rpc/storefront_catalog')) {
        const {p_offset, p_limit} = JSON.parse(req.postData() || '{}');
        const rows = (await q('select p from private.storefront_catalog($1,$2) p', [p_offset ?? 0, p_limit ?? 100])).map(r => r.p);
        return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(rows)});
      }
      const json = (status, body) => route.fulfill({status, contentType: 'application/json', headers: {'access-control-allow-origin': origin}, body: JSON.stringify(body)});
      const bearer = (req.headers()['authorization'] || '').replace(/^Bearer /, '');
      if (url.pathname === '/auth/v1/signup') {
        const b = JSON.parse(req.postData()); if (!b.gotrue_meta_security?.captcha_token) return json(400, {msg: 'captcha required'});
        if (fakeAuth.passwords.has(b.email)) return json(422, {msg: 'User already registered'});
        try { const [{id}] = await q('insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id', [b.email, JSON.stringify(b.data)]); fakeAuth.passwords.set(b.email, {id, password: b.password}); const t = issue(id); return json(200, {access_token: t, refresh_token: 'r-' + t, expires_in: 3600, user: {id, email: b.email}}); }
        catch (e) { return json(500, {msg: 'Database error saving new user'}); }
      }
      if (url.pathname === '/auth/v1/token') {
        const b = JSON.parse(req.postData()); const u = fakeAuth.passwords.get(b.email);
        if (!u || u.password !== b.password) return json(400, {error: 'invalid_grant', error_description: 'Invalid login credentials'});
        const t = issue(u.id); return json(200, {access_token: t, refresh_token: 'r-' + t, expires_in: 3600, user: {id: u.id, email: b.email}});
      }
      if (url.pathname === '/auth/v1/logout') { fakeAuth.tokens.delete(bearer); return route.fulfill({status: 204, headers: {'access-control-allow-origin': origin}}); }
      if (url.pathname === '/rest/v1/customer_accounts') {
        const uid = fakeAuth.tokens.get(bearer); if (!uid) return json(401, {message: 'JWT invalid'});
        if (req.method() === 'GET') return json(200, await asMember(uid, 'select user_id,line_id,line_name,email,fb_name,must_change_password from customer_accounts'));
        if (req.method() === 'PATCH') { const b = JSON.parse(req.postData()); const target = url.searchParams.get('user_id').replace(/^eq\./, '');
          return json(200, await asMember(uid, 'update customer_accounts set line_id=$1,line_name=$2,fb_name=$3 where user_id=$4 returning user_id,line_id,line_name,email,fb_name,must_change_password', [b.line_id, b.line_name, b.fb_name, target])); }
      }
      if (url.pathname.endsWith('/functions/v1/members')) {
        const res = await membersHandler(new Request(origin + '/members', {method: 'POST', headers: {origin, 'content-type': 'application/json', authorization: req.headers()['authorization'] || ''}, body: req.postData()}));
        return json(res.status, await res.json());
      }
      if (url.pathname.endsWith('/functions/v1/self-checkout')) {
        if (req.method() === 'OPTIONS') return route.fulfill({status: 200, headers: {'access-control-allow-origin': origin, 'access-control-allow-headers': 'content-type,apikey,authorization', 'access-control-allow-methods': 'POST,OPTIONS'}});
        const res = await handler(new Request(origin + '/fn', {method: 'POST', headers: {origin, 'content-type': req.headers()['content-type'] || 'application/json', 'x-forwarded-for': ip, ...(req.headers()['authorization'] ? {authorization: req.headers()['authorization']} : {})}, body: req.postDataBuffer()}));
        return route.fulfill({status: res.status, contentType: 'application/json', headers: {'access-control-allow-origin': origin}, body: await res.text()});
      }
      return route.fulfill({status: 404, body: '{}'}); // analytics and anything else: never leaves the sandbox
    });
    await ctx.route('https://challenges.cloudflare.com/**', route => route.fulfill({contentType: 'text/javascript',
      body: "window.turnstile={render:(el,o)=>{window.__verify=()=>setTimeout(()=>o.callback('local-test-token'),50);window.__verify();return 'w1'},reset:()=>window.__verify(),remove:()=>{}};"}));
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log('  page error:', e.message));
    // Seed the cart from a blank page: shop.html saves its own in-memory cart when it finishes loading and could overwrite the seed.
    await ctx.route(origin + '/__seed', route => route.fulfill({contentType: 'text/html', body: '<!doctype html><title>seed</title>'}));
    await page.goto(origin + '/__seed');
    await page.evaluate(([c, l]) => { localStorage.setItem('wj_live_inquiry_cart_v1', JSON.stringify(c || [])); localStorage.setItem('wj_store_locale', l); }, [cart, lang]);
    await page.goto(origin + start + (start.includes('?') ? '&' : '?') + 'lang=' + lang);
    return page;
  };
  const shot = async (page, name) => { if (shots) await page.screenshot({path: path.join(shots, name + '.png'), fullPage: true}); };
  // Other currencies sit under one toggle, then one toggle per currency (975e6d55, 53180ad6).
  const openOther = async page => {
    await page.click('#otherCurrencies > summary');
    for (const group of await page.$$('#currencyGroups > details:not([open]) > summary')) await group.click();
  };
  // While an order can still be paid, the deadline is a countdown under the summary (eeceaae3).
  const payBy = async page => { const text = await page.innerText('#holdTimer'); noAmPm(text); return text; };
  const PAY_BY = /請在 (59|60):\d{2} 內付款（\d{2}\/\d{2} \d{2}:\d{2} 前）/;
  const fill = async (page, {email = `buyer${Math.random().toString(36).slice(2, 7)}@example.com`, method = 'bank', terms = true, member8591 = '1234567'} = {}) => {
    await page.fill('input[name=line_id]', 'fake-line-id');
    await page.fill('input[name=line_name]', '測試買家');
    await page.fill('input[name=email]', email);
    await page.fill('input[name=fb_name]', '測試 FB');
    if (!['bank', 'cardless', 'p8591', 'linepay'].includes(method)) await openOther(page);
    await page.check(`input[name=payment_method][value=${method}]`);
    if (method === 'p8591') await page.fill('input[name=p8591_member]', member8591);
    if (terms) await page.check('input[name=accepted_terms]');
    return email;
  };
  const submit = async page => {
    try { await page.waitForFunction(() => !document.querySelector('#submit').disabled, null, {timeout: 10000}); }
    catch { throw new Error('order button stays disabled; page says: ' + await page.evaluate(() => [document.querySelector('#message')?.textContent, document.querySelector('#cartWarning')?.textContent, document.querySelector('#items')?.innerText].join(' / '))); }
    await page.click('#submit');
    await page.waitForSelector('#emailConfirm[open]');
    await page.click('#emailOk');
    await page.waitForFunction(() => !document.querySelector('#result').hidden, null, {timeout: 15000});
  };
  const zlib = require('zlib');
  const png = (() => { const w = 64, h = 64, raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([x * 4, y * 4, 160], y * (w * 3 + 1) + 1 + x * 3);
    const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([len, td, crc]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
    return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); })();
  const attachProof = async (page, n = 1) => { await page.setInputFiles('#proofInput', Array.from({length: n}, (_, i) => ({name: `receipt-${i}.png`, mimeType: 'image/png', buffer: png}))); await page.waitForFunction(k => document.querySelectorAll('#proofList li').length >= k, n, {timeout: 5000}); };
  const held = async id => Number((await q('select private.checkout_held($1) n', [id]))[0].n);
  const stock = async id => (await q('select quantity_on_hand n from inventory_balances where product_id=$1', [id]))[0]?.n;
  const noOverflow = async page => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'horizontal scroll');
  const noAmPm = text => assert.doesNotMatch(text, /上午|下午|\bAM\b|\bPM\b/, '24-hour clock only');

  let code, orderId;
  let sizesChecked = false;
  const smallTargets = []; // found in step 2, judged in 2b, so a small button does not hide the order flow
  await step('1 條款未勾：按下單會在條款旁顯示紅字、捲過去，不會送出，畫面上沒有任何收款資訊', async () => {
    const page = await newPage([{id: P.normal, qty: 2}]);
    await page.waitForSelector('#items >> text=測試商品 A');
    assert.equal(await page.evaluate(() => document.querySelector('#otherCurrencies').open), false, 'overseas list collapsed by default');
    await fill(page, {terms: false});
    await page.waitForTimeout(400);
    await page.waitForFunction(() => !document.querySelector('#submit').disabled, null, {timeout: 10000}); await page.click('#submit'); await page.waitForTimeout(500);
    assert.match(await page.innerText('#orderForm'), /請先閱讀並勾選同意條款/, 'red text next to the terms');
    assert.equal(await page.evaluate(() => document.querySelector('[name=accepted_terms]').classList.contains('field-invalid')), true);
    assert.equal(await page.evaluate(() => document.activeElement?.name), 'accepted_terms', 'focus moved to the first problem');
    assert.equal(await page.isVisible('#emailConfirm'), false, 'not sent');
    assert.doesNotMatch(await page.content(), /0000012345|0000067890|fake\.collector/, 'no payment details in the page');
    await shot(page, '01-terms-unchecked'); await page.context().close();
  });
  await step('2 正常下單：確認 Email 後同頁看到 WJ 編號、金額、收款資料；02 變唯讀摘要', async () => {
    const page = await newPage([{id: P.normal, qty: 2}]);
    await page.waitForSelector('#items >> text=測試商品 A');
    const email = await fill(page);
    await shot(page, '02-form');
    await openOther(page);
    for (const width of [320, 360, 390]) {   // the form itself, with the overseas list open
      await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150);
      await noOverflow(page);
      const tight = await page.$$eval('button, summary, label.method, a.line-button', es => es.filter(b => b.offsetParent && (b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().height < 44)).map(b => (b.id || b.textContent).trim().slice(0, 20)));
      smallTargets.push(...tight.map(t => `form ${width}px: ${t}`));
      const overlap = await page.$$eval('#twMethods label.method, #currencyGroups label.method', ls => { if (ls.length < 8) throw new Error('overseas methods not shown'); const r = ls.map(l => l.getBoundingClientRect()); for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].left < r[j].right && r[j].left < r[i].right && r[i].top < r[j].bottom && r[j].top < r[i].bottom) return true; return false; });
      assert.equal(overlap, false, width + 'px: method buttons overlap');
      if (shots) await page.screenshot({path: path.join(shots, `02-form-${width}.png`), fullPage: true});
    }
    await page.click('#otherCurrencies > summary'); await page.setViewportSize({width: 390, height: 844});
    await page.waitForFunction(() => !document.querySelector('#submit').disabled, null, {timeout: 10000});
    await page.click('#submit'); await page.waitForSelector('#emailConfirm[open]');
    assert.equal(await page.innerText('#confirmBody .email-row .confirm-value'), email, 'email shown for confirmation');
    await shot(page, '03-email-confirm');
    await page.click('#emailOk');
    await page.waitForFunction(() => document.querySelector('#privateCode')?.value?.includes('.'), null, {timeout: 15000});
    code = await page.inputValue('#privateCode'); orderId = code.split('.')[0];
    const summary = await page.innerText('#orderSummary'), pay = await page.innerText('#payInfo');
    assert.match(summary, /WJ-\d{4}-[A-HJ-NP-Z2-9]{4}/, 'public code'); assert.doesNotMatch(summary, /#\d/, 'no internal order number');
    assert.match(pay, /應付金額：NT\$ 1,000/); assert.match(summary, /待付款/); noAmPm(summary);
    assert.match(await payBy(page), PAY_BY, '60 minutes to pay'); assert.match(await page.innerText('#reportDeadline'), /請於 \d{2}\/\d{2} \d{2}:\d{2} 前在下方回報付款/);
    assert.match(pay, /0000012345/); // delivery-time notes were removed on purpose (e0b398b0, b3a5c9ab)
    assert.equal(await page.isVisible('#orderForm'), false); assert.match(await page.innerText('#contactSummary'), /LINE 名稱\s*測試買家\s*LINE ID\s*fake-line-id\s*Email\s*\S+@example\.com\s*FB 名稱\s*測試 FB/);
    assert.equal(await page.isVisible('#cancelOrder'), false, 'buyer cancel hidden by default');
    assert.equal(await held(P.normal), 2);
    const steps = await page.$$eval('.step', s => s.filter(x => x.offsetParent).map(x => x.textContent)); assert.deepEqual(steps, ['01', '02', '03']);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {origin});
    await page.click('#payInfo button.copy[aria-label="複製 帳號"]');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '0000012345', 'account copied');
    await noOverflow(page); await shot(page, '04-order-created');
    for (const width of [320, 360, 375, 390, 430, 1280]) {
      await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150);
      await noOverflow(page);
      const tight = await page.$$eval('button, a.line-button, input, select', es => es.filter(b => b.offsetParent && b.type !== 'checkbox' && b.type !== 'radio' && (b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().height < 44)).map(b => (b.id || b.name || b.textContent).slice(0, 20)));
      smallTargets.push(...tight.map(t => `order ${width}px: ${t}`));
    }
    sizesChecked = true;
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => /\.[a-f0-9]{64}/.test(localStorage.getItem(k) || ''))), false, 'no lookup code in localStorage');
    await page.context().close();
  });
  await step('2b 下單頁與訂單頁的按鈕：320–1280 寬文字不擠、高度至少 44px', async () => {
    assert.ok(sizesChecked, 'step 2 did not reach the size checks'); assert.deepEqual(smallTargets, []);
  });
  await step('3 離開後用查詢碼查回同一筆（新的瀏覽器）；查詢框不會自動帶入', async () => {
    const page = await newPage();
    assert.equal(await page.inputValue('#lookupCode'), '', 'lookup box empty');
    await page.fill('#lookupCode', code); await page.click('#lookup');
    await page.waitForFunction(id => document.querySelector('#privateCode')?.value?.startsWith(id), orderId, {timeout: 15000});
    assert.match(await page.innerText('#payInfo'), /應付金額：NT\$ 1,000/);
    await page.context().close();
  });
  await step('4 付款回報：未來時間、早於下單各有明確訊息；正確送出後顯示待人工核對且不記為收款', async () => {
    const page = await newPage();
    await page.fill('#lookupCode', code); await page.click('#lookup');
    await page.waitForSelector('#paymentForm input[name=amount]');
    await page.fill('input[name=amount]', '1000'); await page.fill('input[name=last_five]', '12345');
    const setTime = async offsetMin => { const d = new Date(Date.now() + 8 * 3600e3 + offsetMin * 60e3).toISOString(); await page.fill('input[name=paid_date]', d.slice(0, 10)); await page.selectOption('select[name=paid_hour]', d.slice(11, 13)); await page.selectOption('select[name=paid_minute]', d.slice(14, 16)); };
    await setTime(180); await page.click('#report'); await page.waitForTimeout(300);
    assert.match(await page.innerText('#reportStatus'), /不能晚於現在/, 'reason right under the button');
    await setTime(-24 * 60); await page.click('#report'); await page.waitForTimeout(300);
    assert.match(await page.innerText('#reportStatus'), /不能早於下單時間/);
    await shot(page, '05-report-form');
    await page.click('#paidNow'); await page.click('#report'); await page.waitForTimeout(300);
    assert.match(await page.innerText('#reportStatus'), /請附上 1–3 張付款截圖/, 'screenshot required');
    await page.setInputFiles('#proofInput', [{name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 fake')}]); await page.waitForTimeout(300);
    assert.match(await page.innerText('#message'), /格式不支援/, 'PDF refused in the browser');
    await attachProof(page, 2); await shot(page, '05b-proofs');
    await page.click('#report'); await page.waitForTimeout(300);
    if (/和這筆訂單應付/.test(await page.innerText('#reportStatus'))) await page.click('#report'); // amount differs from the total: press again to confirm
    await page.waitForFunction(() => /已回報付款/.test(document.querySelector('#orderSummary').innerText), null, {timeout: 10000});
    assert.match(await page.innerText('#orderSummary'), /已回報付款・待人工核對/);
    const stored = await q("select name,metadata from storage.objects where bucket_id='payment-proofs' and name like $1", [orderId + '/%']);
    assert.equal(stored.length, 2, 'two screenshots stored under the order'); assert.ok(stored.every(r => r.name.endsWith('.jpg') && r.metadata.size < 200000), 'resized JPEGs');
    assert.equal((await q('select received_amount_twd n from orders where id=$1', [orderId]))[0].n, 0, 'not counted as received');
    await noOverflow(page); await shot(page, '06-reported'); await page.context().close();
  });
  await step('5 後台核款：部分入帳擋下，全額才可待交付；重複按完成只扣一次庫存', async () => {
    const version = async () => (await q('select updated_at from orders where id=$1', [orderId]))[0].updated_at;
    await q('update orders set received_amount_twd=600 where id=$1', [orderId]);
    await assert.rejects(admin('ready', {id: orderId, version: (await version()).toISOString()}), /payment/i);
    await q('update orders set received_amount_twd=1000 where id=$1', [orderId]);
    await admin('ready', {id: orderId, version: (await version()).toISOString()});
    const key = '20000000-0000-4000-8000-000000000001';
    await q('select public.admin_complete_order_and_deduct_stock($1,$2)', [orderId, key]);
    await q('select public.admin_complete_order_and_deduct_stock($1,$2)', [orderId, key]);
    assert.equal(await stock(P.normal), 1); assert.equal(await held(P.normal), 0);
    const r = await callFn({action: 'lookup', payload: {id: orderId}, secret: code.split('.')[1]});
    assert.equal(r.body.data.status, 'completed');
  });
  await step('4b iPhone 實測重現：金額 2、末五碼 2、1 張截圖連按 3 次 → 按鈕下方紅字說末五碼、不送出；改好後提醒金額不同，再按一次才送出，送出中顯示「送出中…」', async () => {
    const page = await newPage([{id: P.methods, qty: 1}]);
    await page.waitForSelector('#items >> text=付款方式');
    await fill(page, {method: 'bank'}); await submit(page);
    const calls = []; page.on('request', r => { if (r.method() === 'POST' && /functions\/v1\/self-checkout/.test(r.url()) && /multipart/.test(r.headers()['content-type'] || '')) calls.push(r.url()); });
    await page.fill('input[name=amount]', '2'); await page.fill('input[name=last_five]', '2'); await attachProof(page); await page.click('#paidNow');
    for (let i = 0; i < 3; i++) { await page.click('#report'); await page.waitForTimeout(200); }
    assert.match(await page.innerText('#reportStatus'), /請填付款帳號末五碼（5 位數字）/, 'reason under the button');
    assert.equal(await page.isVisible('#reportStatus'), true);
    assert.equal(await page.evaluate(() => document.querySelector('[name=last_five]').classList.contains('field-invalid')), true, 'field marked red');
    assert.equal(calls.length, 0, 'nothing sent'); assert.equal(await page.isDisabled('#report'), false, 'button not stuck');
    await page.fill('input[name=last_five]', '12345'); await page.click('#report'); await page.waitForTimeout(300);
    assert.match(await page.innerText('#reportStatus'), /填的金額 NT\$ 2 和這筆訂單應付 NT\$ 120 不同/, 'amount differs: asks to confirm'); assert.equal(calls.length, 0);
    await page.evaluate(() => { window.__states = []; new MutationObserver(() => window.__states.push(document.querySelector('#report').textContent)).observe(document.querySelector('#report'), {childList: true, characterData: true, subtree: true}); });
    await page.click('#report'); await page.click('#report', {force: true}).catch(() => {});
    await page.waitForFunction(() => /已回報付款/.test(document.querySelector('#orderSummary').innerText), null, {timeout: 10000});
    assert.ok((await page.evaluate(() => window.__states)).includes('送出中…'), 'shows 送出中…'); assert.equal(calls.length, 1, 'sent once even when pressed twice');
    await shot(page, '05c-report-reasons'); await page.context().close();
  });
  await step('6 台幣轉帳、無卡存款、LINE Pay 各走一次下單＋回報（8591 不回報，見 6b）', async () => {
    for (const [method, check, report] of [
      ['bank', /0000012345/, {last_five: '11111'}],
      ['cardless', /0000067890/, {}],
      ['linepay', /LINE ID：fake\.collector[\s\S]*名稱：測試代收人[\s\S]*應付金額：NT\$ 120/, {}],
    ]) {
      const page = await newPage([{id: P.methods, qty: 1}]);
      await page.waitForSelector('#items >> text=付款方式');
      await fill(page, {method}); await submit(page);
      assert.match(await page.innerText('#payInfo'), check, method + ' details');
      await page.fill('input[name=amount]', '120');
      if (report.last_five) await page.fill('input[name=last_five]', report.last_five);
      await attachProof(page); await page.click('#paidNow'); await page.click('#report');
      await page.waitForFunction(() => /已回報付款/.test(document.querySelector('#orderSummary').innerText), null, {timeout: 10000});
      if (method === 'linepay') await shot(page, '07-linepay');
      await page.context().close();
    }
  });
  await step('6a LINE Pay：下單前不露出代收資料，下單後才顯示（來自後台設定）並提醒防詐騙；沒附截圖送不出', async () => {
    const page = await newPage([{id: P.methods, qty: 1}]);
    await page.waitForSelector('#items >> text=付款方式');
    await fill(page, {method: 'linepay'});
    // The collector's details moved from the form to the placed order (eeceaae3, 41954139).
    assert.equal(await page.isVisible('#methodNote'), false); assert.doesNotMatch(await page.content(), /fake\.collector|測試代收人/, 'no collector details before ordering');
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150); await noOverflow(page); if (shots) { await page.locator('.methods').scrollIntoViewIfNeeded(); await page.screenshot({path: path.join(shots, `22-linepay-note-${width}.png`)}); } }
    await submit(page);
    assert.match(await page.innerText('#payInfo'), /加 LINE 好友[\s\S]*LINE ID：fake\.collector[\s\S]*名稱：測試代收人[\s\S]*防詐騙：請只加本頁顯示的 LINE ID/);
    assert.match(await payBy(page), PAY_BY, '60-minute hold');
    await page.fill('input[name=amount]', '120'); await page.click('#paidNow'); await page.click('#report'); await page.waitForTimeout(300);
    assert.match(await page.innerText('#reportStatus'), /請附上 1–3 張付款截圖/);
    const r = await callFn({action: 'report', secret: (await page.inputValue('#privateCode')).split('.')[1], payload: {id: (await page.inputValue('#privateCode')).split('.')[0], report: {amount: 120, paid_at: new Date().toISOString()}}});
    assert.equal(r.status, 400); assert.equal(r.body.error, 'proof_required', 'server refuses too');
    await page.context().close();
  });
  await step('6b 8591：會員編號只收數字；送出後顯示 12 小時開賣場訊息、沒有銀行資料與回報表；開賣場後客人看到保留期限', async () => {
    const page = await newPage([{id: P.methods, qty: 1}]);
    await page.waitForSelector('#items >> text=付款方式');
    await fill(page, {method: 'p8591', member8591: 'No.12a'});
    assert.equal(await page.isVisible('#p8591Field'), true); assert.match(await page.innerText('#p8591Field'), /8591 台灣區會員編號（必填）\s*No\./);
    await page.waitForFunction(() => !document.querySelector('#submit').disabled, null, {timeout: 10000}); await page.click('#submit'); await page.waitForTimeout(300);
    assert.match(await page.innerText('#p8591Field'), /8591 會員編號只能填數字/, 'red text under the field'); assert.equal(await page.isVisible('#emailConfirm'), false, 'not sent');
    assert.match(await page.innerText('#p8591Amounts'), /商品小計：NT\$ 120\s+8591 手續費（6%，最低 NT\$ 6，由買家負擔）：NT\$ 7\s+8591 應付金額：NT\$ 127/, 'amounts shown before ordering');
    // 5 digits: allowed only after the buyer confirms; "go back" keeps the form.
    await page.fill('input[name=p8591_member]', '12345'); await page.evaluate(() => { document.getElementById('message').textContent = ''; }); await page.click('#submit');
    await page.waitForSelector('#digitsConfirm[open]'); assert.equal(await page.innerText('#digitsText'), '這個編號是 5 位數，一般 8591 會員編號是 6–7 位數，請確認是否正確');
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150); if (shots) await page.screenshot({path: path.join(shots, `24-8591-digits-${width}.png`)}); }
    await page.click('#digitsBack'); assert.equal(await page.isVisible('#emailConfirm'), false, 'not sent after going back');
    await page.click('#submit'); await page.waitForSelector('#digitsConfirm[open]'); await page.click('#digitsOk'); await page.waitForSelector('#emailConfirm[open]', {timeout: 5000}); await page.click('#emailBack');
    await page.fill('input[name=p8591_member]', '1234567'); await page.click('#submit'); await page.waitForSelector('#emailConfirm[open]', {timeout: 5000}); assert.equal(await page.isVisible('#digitsConfirm'), false, '6-7 digits go straight on'); await page.click('#emailBack');
    await page.evaluate(() => { document.getElementById('message').textContent = ''; });
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150); await noOverflow(page);
      const tight = await page.$$eval('button, label.method, #p8591Field input', es => es.filter(b => b.offsetParent && (b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().height < 44)).map(b => (b.id || b.name || b.textContent).trim().slice(0, 20)));
      assert.deepEqual(tight, [], width + 'px: squeezed');
      if (shots) { await page.locator('#p8591Amounts').scrollIntoViewIfNeeded(); await page.screenshot({path: path.join(shots, `20-8591-field-${width}.png`)}); } }
    await submit(page);
    const placed = '已收到訂單！Wu Jacky 會在 12 小時內於 8591 開立您的專屬賣場，開立後保留 24 小時，請於期限內在 8591 完成購買。';
    assert.equal(await page.innerText('#message'), placed + ' 8591 應付金額：NT$ 127（商品小計 NT$ 120＋8591 手續費 NT$ 7）'); assert.match(await page.innerText('#payInfo'), new RegExp(placed));
    assert.match(await page.innerText('#payInfo'), /商品小計：NT\$ 120\s+8591 手續費（6%，最低 NT\$ 6，由買家負擔）：NT\$ 7\s+8591 應付金額：NT\$ 127/, 'three amount lines');
    assert.match(await page.innerText('#orderSummary'), /8591 應付金額：NT\$ 127/);
    assert.doesNotMatch(await page.innerText('#payInfo'), /0000012345|銀行|帳號/, 'no bank details'); assert.equal(await page.isVisible('#paymentForm'), false, 'no payment report form');
    const summary = await page.innerText('#orderSummary'); assert.match(summary, /待開賣場/); assert.match(summary, /8591 會員編號：No\. 1234567/); assert.doesNotMatch(summary, /保留期限/);
    for (const width of [320, 390]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(150); await noOverflow(page); if (shots) { await page.locator('#result').scrollIntoViewIfNeeded(); await page.screenshot({path: path.join(shots, `21-8591-placed-${width}.png`)}); } }
    const c = await page.inputValue('#privateCode'), id8 = c.split('.')[0];
    await q("update orders set created_at=now()-interval '2 hours' where id=$1", [id8]); await q('select private.checkout_expire_due()');
    assert.equal((await q('select status from orders where id=$1', [id8]))[0].status, 'pending_review', 'not cancelled after 60 minutes');
    await admin('open_store', {id: id8});
    await page.click('#refreshOrder'); await page.waitForFunction(() => /已開專屬賣場/.test(document.querySelector('#payInfo').innerText), null, {timeout: 10000});
    assert.match(await page.innerText('#payInfo'), /已開專屬賣場（保留至 \d{2}\/\d{2} \d{2}:\d{2}）/); noAmPm(await page.innerText('#payInfo'));
    assert.match(await payBy(page), /請在 2[34]:\d{2}:\d{2} 內付款/, '24 hours after the listing opens');
    if (shots) { await page.setViewportSize({width: 390, height: 900}); await page.locator('#result').scrollIntoViewIfNeeded(); await page.screenshot({path: path.join(shots, '23-8591-opened-390.png')}); }
    await page.context().close();
  });
  await step('7 海外付款方式：只顯示請先聯繫與綠色 LINE 按鈕，下單鍵不能按；直接打 API 也被拒', async () => {
    const page = await newPage([{id: P.methods, qty: 1}]);
    await page.waitForSelector('#items >> text=付款方式');
    await fill(page, {method: 'paypal'}); await page.waitForTimeout(300);
    assert.equal(await page.isVisible('#otherNotice'), true); assert.match(await page.innerText('#otherNotice'), /請先聯繫我們/);
    assert.equal(await page.evaluate(() => document.querySelector('#submit').disabled), true);
    assert.equal(await page.$eval('#otherLine', a => getComputedStyle(a).backgroundColor), 'rgb(5, 132, 58)'); // darker LINE green for contrast (0699a623)
    await noOverflow(page); await shot(page, '08-overseas'); await page.context().close();
    const r = await callFn({action: 'create', captcha: 't', secret: 'e'.repeat(64), payload: apiOrder({payment_method: 'paypal'})});
    assert.equal(r.status, 400); assert.equal(r.body.error, 'method_unavailable');
  });
  await step('8 付款期限已過仍可回報、庫存保留；回報期限也過：真的改為已取消、釋放庫存，客人看到「已自動取消」', async () => {
    const body = {action: 'create', captcha: 't', secret: 'b'.repeat(64), payload: apiOrder({items: [{id: P.expire, qty: 1, expected_price: 150}]})};
    const r = await callFn(body); assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(await held(P.expire), 1);
    const holdEnded = minutes => q(`update app_settings set value=jsonb_set(value,'{hold_until}',to_jsonb((now()-make_interval(mins=>$2))::text)) where key=$1`, ['checkout_order:' + body.payload.request_id, minutes]);
    // 60 minutes to pay, then 60 more to report a payment made in time (a2765bf1).
    await holdEnded(59);
    const late = await callFn({action: 'lookup', payload: {id: body.payload.request_id}, secret: 'b'.repeat(64)});
    assert.equal(late.body.data.status, 'pending_review', 'still open while a report is allowed'); assert.equal(late.body.data.pay_closed, true); assert.equal(await held(P.expire), 1, 'stock kept');
    await holdEnded(61);
    const page = await newPage();
    await page.fill('#lookupCode', body.payload.request_id + '.' + 'b'.repeat(64)); await page.click('#lookup');
    await page.waitForFunction(() => /期限內未收到付款回報，已自動取消/.test(document.querySelector('#orderSummary')?.innerText || ''), null, {timeout: 10000});
    assert.equal(await held(P.expire), 0, 'released');
    assert.equal((await q('select status from orders where id=$1', [body.payload.request_id]))[0].status, 'cancelled');
    assert.equal(await page.isVisible('#paymentForm'), false);
    await shot(page, '09-auto-cancelled'); await page.context().close();
  });
  await step('9 同一筆下單重送：只成立一筆、只保留一次', async () => {
    const body = {action: 'create', captcha: 't', secret: 'c'.repeat(64), payload: apiOrder()};
    const [a, b] = [await callFn(body, '192.0.2.9'), await callFn(body, '192.0.2.9')];
    assert.equal(a.status, 200); assert.equal(b.status, 200); assert.equal(a.body.data.id, b.body.data.id);
  });
  await step('10 多人搶最後一件：5 人同時下單只有 1 人成功', async () => {
    const tries = await Promise.all([1, 2, 3, 4, 5].map(n => callFn({action: 'create', captcha: 't', secret: String(n).repeat(64),
      payload: apiOrder({items: [{id: P.last, qty: 1, expected_price: 300}]})}, '192.0.2.1' + n)));
    assert.equal(tries.filter(t => t.status === 200).length, 1, tries.map(t => t.status).join(','));
    assert.equal(await held(P.last), 1);
  });
  await step('11 同一位客人的未付款訂單上限：預設 1 張；後台改成 2 張就最多 2 張', async () => {
    const email = 'limit@example.com';
    const a = await callFn({action: 'create', captcha: 't', secret: 'd'.repeat(64), payload: apiOrder({email})});
    const b = await callFn({action: 'create', captcha: 't', secret: 'd'.repeat(64), payload: apiOrder({email})});
    const c = await callFn({action: 'create', captcha: 't', secret: 'd'.repeat(64), payload: apiOrder({email})});
    assert.deepEqual([a.status, b.status, c.status], [200, 429, 429], 'default limit is 1 since a2765bf1');
    await setConfig({max_unpaid_per_buyer: 2});
    try {
      const more = []; for (let i = 0; i < 2; i++) more.push((await callFn({action: 'create', captcha: 't', secret: 'd'.repeat(64), payload: apiOrder({email})})).status);
      assert.deepEqual(more, [200, 429], 'second order allowed, third refused');
    } finally { await setConfig({max_unpaid_per_buyer: 1}); }
  });
  await step('12 下單途中改價：擋下並請客人重新整理', async () => {
    const page = await newPage([{id: P.reprice, qty: 1}]);
    await page.waitForSelector('#items >> text=會改價');
    await fill(page);
    await page.waitForFunction(() => !document.querySelector('#submit').disabled);
    await q('update products set public_price_twd=250 where id=$1', [P.reprice]);
    await page.click('#submit'); await page.waitForSelector('#emailConfirm[open]'); await page.click('#emailOk'); await page.waitForTimeout(1200);
    assert.equal(await held(P.reprice), 0);
    assert.match(await page.innerText('#message'), /價格已更新/);
    await page.context().close();
  });
  await step('13 詢價商品與未知庫存：標出是哪一項、不會被下單、留在購物車；只剩這些時不能下單，直接打 API 也被拒', async () => {
    const page = await newPage([{id: P.inquiry, qty: 1}, {id: P.unknown, qty: 1}, {id: P.methods, qty: 1}]);
    await page.waitForSelector('#items >> text=未知庫存');
    // Since 82a9f855 the items that can be bought are ordered on their own; the others are flagged and stay in the cart.
    const flagged = await page.$$eval('#items .item.problem', rows => rows.map(r => r.innerText)); assert.equal(flagged.length, 2);
    for (const name of ['測試商品 詢價', '測試商品 未知庫存']) assert.ok(flagged.some(t => t.includes(name) && /請洽詢（這次不結帳）/.test(t)), name + ' flagged');
    assert.match(await page.innerText('#items'), /購物車還有 2 項需要先處理，這次不會一起結帳/);
    await fill(page); await shot(page, '10-cart-problems'); await submit(page);
    const ordered = (await page.inputValue('#privateCode')).split('.')[0];
    assert.deepEqual((await q('select product_id,quantity from order_items where order_id=$1', [ordered])).map(r => [r.product_id, r.quantity]), [[P.methods, 1]], 'only the item with a price and stock is ordered');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('wj_live_inquiry_cart_v1')).map(i => i.id)), [P.inquiry, P.unknown], 'the others stay in the cart');
    await page.context().close();
    const only = await newPage([{id: P.inquiry, qty: 1}, {id: P.unknown, qty: 1}]);
    await only.waitForSelector('#items >> text=未知庫存'); await fill(only); await only.waitForTimeout(300);
    assert.equal(await only.evaluate(() => document.querySelector('#submit').disabled), true);
    assert.match(await only.innerText('#cartWarning'), /沒有可以直接結帳的商品/);
    await only.context().close();
    for (const [id, price] of [[P.inquiry, 1], [P.unknown, 400]]) {
      const r = await callFn({action: 'create', captcha: 't', secret: '9'.repeat(64), payload: apiOrder({items: [{id, qty: 1, expected_price: price}]})});
      assert.notEqual(r.status, 200, 'server refuses ' + id); assert.equal(await held(id), 0);
    }
  });
  await step('14 數量不能加超過庫存', async () => {
    const page = await newPage([{id: P.normal, qty: 1}]);
    await page.waitForSelector('#items >> text=測試商品 A');
    for (let i = 0; i < 5; i++) { const plus = await page.$('#items .qty-row button:nth-child(3)'); if (await plus.isDisabled()) break; await plus.click(); }
    assert.equal(await page.innerText('#items .qty'), '1', 'stock 1 left after order 1 delivered');
    await page.context().close();
  });
  await step('15 自助下單關閉：不接新單，既有訂單仍可查；訪客開關關閉時要求登入', async () => {
    await setConfig({enabled: false});
    const r = await callFn({action: 'create', captcha: 't', secret: 'f'.repeat(64), payload: apiOrder()});
    assert.equal(r.status, 503); assert.equal(r.body.error, 'closed');
    assert.equal((await callFn({action: 'lookup', payload: {id: orderId}, secret: code.split('.')[1]})).status, 200);
    await setConfig({enabled: true, allow_guest_checkout: false});
    const g = await callFn({action: 'create', captcha: 't', secret: 'f'.repeat(64), payload: apiOrder()});
    assert.equal(g.status, 401); assert.equal(g.body.error, 'login_required');
    const page = await newPage([{id: P.methods, qty: 1}]);
    await page.waitForSelector('#signInNotice:not([hidden])');
    await shot(page, '11-sign-in-required'); await page.context().close();
    await setConfig({allow_guest_checkout: true});
  });
  await step('16 錯的查詢碼看不到別人的訂單', async () => {
    assert.equal((await callFn({action: 'lookup', payload: {id: orderId}, secret: 'e'.repeat(64)})).status, 404);
  });
  await step('17 英文：整頁英文、時間為 24 小時制', async () => {
    const page = await newPage([{id: P.methods, qty: 1}], {lang: 'en'});
    await page.waitForSelector('#items >> text=TEST');
    await fill(page); await submit(page);
    const text = await page.innerText('main');
    assert.doesNotMatch(text.replace(/測試[^\n]*|假資料[^\n]*/g, ''), /[一-鿿]/, 'no Chinese outside fake data');
    assert.match(text, /Pay within \d+:\d{2} \(by \d{2}\/\d{2} \d{2}:\d{2}, Taiwan time\)/); assert.match(text, /report it below by \d{2}\/\d{2} \d{2}:\d{2} \(Taiwan time\)/); noAmPm(text);
    await noOverflow(page); await shot(page, '12-english-order'); await page.context().close();
  });

  // ===================== Members (batch 2) =====================
  const memberEmailA = 'member-a@example.com', memberEmailB = 'member-b@example.com', passA = 'member-a-password-1', passB = 'member-b-password-1';
  let orderA;
  await step('18 預設不開放訪客：未登入看得到「先登入／註冊」但不能填資料、不能下單，購物清單保留', async () => {
    await setConfig({allow_guest_checkout: false});
    const page = await newPage([{id: P.methods, qty: 2}]);
    await page.waitForSelector('#signInNotice:not([hidden])');
    // Since 41954139 guests can read the payment methods and terms, but nothing can be filled in or sent.
    await page.waitForFunction(() => !document.querySelector('#guestPrompt').hidden);
    assert.deepEqual(await page.evaluate(() => ['line_name', 'line_id', 'email', 'fb_name', 'note', 'accepted_terms', 'p8591_member'].filter(k => !document.querySelector('#orderForm').elements[k].disabled)), [], 'contact fields and terms locked');
    await page.waitForTimeout(400); assert.equal(await page.evaluate(() => document.querySelector('#submit').disabled), true, 'guests cannot order');
    assert.match(await page.getAttribute('#signInLink', 'href'), /account\.html\?next=checkout/);
    await page.click('#signInLink'); await page.waitForURL(/account\.html/);
    assert.match(await page.evaluate(() => localStorage.getItem('wj_live_inquiry_cart_v1')), /"qty":2/, 'cart kept');
    await page.context().close();
  });
  await step('19 會員 A 註冊 → 自動回到下單頁並帶入資料 → 下單（沒有查詢碼）→ 我的訂單看得到', async () => {
    const page = await newPage([{id: P.methods, qty: 2}], {start: '/account.html?next=checkout'});
    await page.click('#tabSignUp');
    const f = '#signUpForm ';
    await page.fill(f + 'input[name=email]', memberEmailA); await page.fill(f + 'input[name=password]', passA); await page.fill(f + 'input[name=password_confirm]', passA);
    await page.fill(f + 'input[name=line_id]', 'member-a-line'); await page.fill(f + 'input[name=line_name]', '會員甲'); await page.fill(f + 'input[name=fb_name]', '甲 FB');
    await shot(page, '13-signup');
    await page.click('#signUpButton');
    await page.waitForURL(/checkout\.html/, {timeout: 15000});
    try { await page.waitForFunction(() => document.querySelector('input[name=line_name]').value === '會員甲', null, {timeout: 10000}); } catch { throw new Error('profile not filled: ' + await page.evaluate(() => [location.href, document.querySelector('#message')?.textContent, document.querySelector('input[name=line_name]')?.value, document.querySelector('#memberBar')?.hidden].join(' / '))); }
    assert.equal(await page.inputValue('input[name=email]'), memberEmailA);
    assert.equal(await page.isVisible('#memberBar'), true);
    assert.equal(await page.evaluate(() => JSON.stringify(Object.values(localStorage)).includes('member-a-password')), false, 'password not kept in the browser');
    await page.check('input[name=payment_method][value=bank]'); await page.check('input[name=accepted_terms]');
    await submit(page);
    assert.equal(await page.isVisible('#codeBox'), false, 'members get no lookup code');
    orderA = (await page.innerText('#orderSummary')).match(/WJ-\d{4}-[A-Z0-9]{4}/)[0];
    await page.goto(origin + '/account.html?lang=zh');
    await page.waitForSelector('#orders .order-row');
    assert.match(await page.innerText('#orders'), new RegExp(orderA));
    // An 8591 order by the same member: "my orders" shows subtotal, 8591 fee and amount to pay.
    const tokenA = [...fakeAuth.tokens].filter(([, id]) => id === fakeAuth.passwords.get(memberEmailA).id).pop()[0];
    const order8591 = () => callFn({action: 'create', captcha: 't', secret: 'f'.repeat(64), payload: apiOrder({payment_method: 'p8591', p8591_member: '7654321', items: [{id: P.methods, qty: 1, expected_price: 120}]})}, '192.0.2.150', 'Bearer ' + tokenA);
    assert.equal((await order8591()).status, 429, 'one unpaid order per member by default');
    await setConfig({max_unpaid_per_buyer: 2}); const r8 = await order8591(); await setConfig({max_unpaid_per_buyer: 1});
    assert.equal(r8.status, 200, JSON.stringify(r8.body));
    await page.reload(); await page.waitForSelector('#orders .order-row');
    assert.match(await page.innerText('#orders'), /商品小計：NT\$ 120｜8591 手續費（6%，最低 NT\$ 6，由買家負擔）：NT\$ 7｜8591 應付金額：NT\$ 127/);
    await noOverflow(page); await shot(page, '14-my-orders');
    await page.click(`#orders .order-row:has-text("${orderA}")`); await page.waitForURL(/checkout\.html\?order=/);
    await page.waitForFunction(code => document.querySelector('#orderSummary')?.innerText.includes(code), orderA, {timeout: 10000});
    await page.fill('input[name=amount]', '240'); await page.fill('input[name=last_five]', '22222'); await attachProof(page); await page.click('#paidNow'); await page.click('#report');
    await page.waitForFunction(() => /已回報付款/.test(document.querySelector('#orderSummary').innerText), null, {timeout: 10000});
    await page.context().close();
  });
  let orderAId;
  await step('20 會員 B 看不到 A 的訂單：我的訂單沒有、直接開 A 的訂單網址也查不到', async () => {
    orderAId = (await q('select id from orders where public_code=$1', [orderA]))[0].id;
    const page = await newPage(null, {start: '/account.html'});
    await page.click('#tabSignUp'); const f = '#signUpForm ';
    await page.fill(f + 'input[name=email]', memberEmailB); await page.fill(f + 'input[name=password]', passB); await page.fill(f + 'input[name=password_confirm]', passB);
    await page.fill(f + 'input[name=line_id]', 'member-b-line'); await page.fill(f + 'input[name=line_name]', '會員乙');
    await page.click('#signUpButton'); await page.waitForSelector('#signedIn:not([hidden])');
    assert.doesNotMatch(await page.innerText('#ordersCard'), new RegExp(orderA));
    await page.goto(origin + '/checkout.html?order=' + orderAId + '&lang=zh'); await page.waitForTimeout(1500);
    assert.equal(await page.isVisible('#result'), false); assert.match(await page.innerText('#message'), /找不到這張訂單/);
    await page.context().close();
  });
  await step('21 管理員重設臨時密碼：A 用臨時密碼登入後必須先改密碼，改完才能下單', async () => {
    const res = await membersHandler(new Request(origin + '/members', {method: 'POST', headers: {origin, 'content-type': 'application/json', authorization: 'Bearer ' + adminToken}, body: JSON.stringify({action: 'reset_password', user_id: fakeAuth.passwords.get(memberEmailA).id})}));
    const {temporary_password: temp} = await res.json(); assert.equal(temp.length, 14);
    assert.equal(JSON.stringify(await q("select * from audit_logs where action='member_password_reset'")).includes(temp), false, 'temp password not stored');
    const page = await newPage([{id: P.methods, qty: 1}], {start: '/account.html'});
    await page.fill('#signInForm input[name=email]', memberEmailA); await page.fill('#signInForm input[name=password]', temp);
    await page.waitForFunction(() => !!window.turnstile); await page.waitForTimeout(200); // let the stubbed CAPTCHA answer first, as a person would
    await page.click('#signInButton');
    try { await page.waitForSelector('#forceChange:not([hidden])', {timeout: 10000}); } catch (e) { throw new Error('force change not shown; page says: ' + (await page.evaluate(() => [...document.querySelectorAll('#message,[role=alert],.message')].map(x => x.textContent).join(' / '))) + ' | temp=' + JSON.stringify(temp.replace(/[A-Za-z0-9]/g, 'x'))); }
    assert.equal(await page.isVisible('#ordersCard'), false);
    const r = await callFn({action: 'my_orders', payload: {}}, '192.0.2.200', 'Bearer ' + [...fakeAuth.tokens].find(([, id]) => id === fakeAuth.passwords.get(memberEmailA).id)[0]);
    assert.equal(r.body.error, 'password_change_required', 'server refuses until changed');
    await shot(page, '15-force-change');
    await page.fill('#changeForm input[name=password]', 'member-a-new-password'); await page.fill('#changeForm input[name=password_confirm]', 'member-a-new-password');
    await page.click('#changeButton'); await page.waitForSelector('#signedIn:not([hidden])');
    await page.waitForFunction(code => document.getElementById('ordersCard').innerText.includes(code), orderA, {timeout: 10000}); // the list shows a loading line first
    assert.match(await page.innerText('#ordersCard'), new RegExp(orderA));
    await page.context().close();
  });
  await step('22 會員頁手機 320/360/390：無橫向捲動、按鈕文字完整不擠', async () => {
    const page = await newPage(null, {start: '/account.html'});
    for (const view of ['signin', 'signup']) {
      if (view === 'signup') await page.click('#tabSignUp');
      for (const width of [320, 360, 390]) {
        await page.setViewportSize({width, height: 900}); await page.waitForTimeout(120); await noOverflow(page);
        const tight = await page.$$eval('button, a.line-button, input', es => es.filter(b => b.offsetParent && (b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().height < 44)).map(b => (b.id || b.name || b.textContent).slice(0, 20)));
        assert.deepEqual(tight, [], `${view} ${width}px`);
        if (width === 320 && shots) await page.screenshot({path: path.join(shots, `16-account-${view}-320.png`), fullPage: true});
      }
    }
    await page.context().close();
  });

  // ---------- 折扣（只有這一組會套用 discounts.sql；D1 先確認沒套用時和以前一樣） ----------
  const disc = async (action, payload = {}) => (await q('select private.admin_discounts($1,$2::jsonb) d', [action, JSON.stringify(payload)]))[0].d;
  const sale = async patch => { const st = await disc('status'); return disc('save_site', {version: st.version, enabled: true, percent: 5, starts_at: new Date(Date.now() - 60000).toISOString(), ends_at: new Date(Date.now() + 86400000).toISOString(), text: '週年慶感謝祭', ...patch}); };
  const total = page => page.innerText('#total'), waitTotal = (page, text) => page.waitForFunction(t => document.querySelector('#total').innerText.replace(/\s+/g, ' ').includes(t), text, {timeout: 10000});
  const orderRow = async () => (await q('select id,public_subtotal_twd total from orders order by created_at desc limit 1'))[0];
  let discMember, session;
  const memberPage = async cart => { const page = await newPage(cart); await page.evaluate(s => { for (const [k, v] of s) localStorage.setItem(k, v); }, session); await page.reload(); await page.waitForFunction(() => document.querySelector('input[name=line_name]').value === '折扣會員', null, {timeout: 10000}); return page; };
  await step('D1 折扣 SQL 還沒套用：結帳頁和商品頁沒有任何折扣字樣，下單照原價', async () => {
    const page = await newPage([{id: P.normal, qty: 1}]); await page.waitForSelector('#items >> text=測試商品 A');
    assert.equal((await total(page)).trim(), '商品合計 NT$ 500'); await fill(page); await submit(page); assert.doesNotMatch(await page.innerText('body'), /折扣|原價/); assert.equal((await orderRow()).total, 500); await page.context().close();
    const shop = await newPage(null, {start: '/shop.html'}); await shop.waitForSelector('#selfOrderNotice:not([hidden])'); assert.equal(await shop.locator('#siteDiscount,#cartDiscount').count(), 0); await shop.context().close();
    await db.exec(fs.readFileSync(path.join(root, 'supabase/review/discounts.sql'), 'utf8')); await q("insert into auth.users(id,email) values($1,'owner@example.com') on conflict do nothing", [ADMIN]); await q('insert into private.discount_owner(user_id) values($1)', [ADMIN]);
  });
  await step('D2 個人折扣：會員登入後自動套用，三行金額、確認視窗、8591、訂單一致，用過就沒有', async () => {
    const page = await newPage([{id: P.methods, qty: 2}], {start: '/account.html?next=checkout'}); await page.click('#tabSignUp'); const f = '#signUpForm ';
    for (const [k, v] of [['email', 'discount-member@example.com'], ['password', 'discount-password-1'], ['password_confirm', 'discount-password-1'], ['line_id', 'discount-line'], ['line_name', '折扣會員'], ['fb_name', '折扣 FB']]) await page.fill(f + `input[name=${k}]`, v);
    await page.click('#signUpButton'); await page.waitForURL(/checkout\.html/, {timeout: 15000}); await waitTotal(page, 'NT$ 240'); assert.doesNotMatch(await total(page), /折扣/);
    session = (await page.evaluate(() => Object.entries(localStorage))).filter(([k]) => k !== 'wj_live_inquiry_cart_v1'); await page.context().close();
    discMember = (await q("select id from auth.users where email='discount-member@example.com'"))[0].id;
    await disc('issue', {id: crypto.randomUUID(), user_id: discMember, kind: 'fixed', value: 40, expires_at: null, reason: '老客人回饋'});
    const p = await memberPage([{id: P.methods, qty: 2}]); await waitTotal(p, '個人折扣'); assert.match((await total(p)).replace(/\s+/g, ' '), /原價 NT\$ 240 個人折扣 −NT\$ 40 應付 NT\$ 200/);
    await p.check('input[name=payment_method][value=p8591]'); await p.fill('input[name=p8591_member]', '1234567'); assert.match(await p.innerText('#p8591Amounts'), /200/); await p.check('input[name=accepted_terms]');
    for (const width of [320, 390, 768, 1280]) { await p.setViewportSize({width, height: 900}); await p.waitForTimeout(120); await noOverflow(p); if (width === 390) await shot(p, 'D2-personal-390'); }
    await p.waitForFunction(() => !document.querySelector('#submit').disabled); await p.click('#submit'); await p.waitForTimeout(400);
    for (const id of ['#digitsOk', '#emailOk']) if (await p.isVisible(id)) { if (id === '#emailOk') { assert.match((await p.innerText('#confirmBody')).replace(/\s+/g, ' '), /原價.*240.*個人折扣.*40/); await shot(p, 'D2-confirm'); } await p.click(id); await p.waitForTimeout(300); }
    await p.waitForFunction(() => !document.querySelector('#result').hidden, null, {timeout: 15000}); assert.match(await p.innerText('#orderSummary'), /折扣：個人折扣，原價 NT\$ 240，折 NT\$ 40/); assert.equal((await orderRow()).total, 200); await shot(p, 'D2-order'); await p.context().close();
    const again = await memberPage([{id: P.methods, qty: 2}]); await waitTotal(again, '商品合計 NT$ 240'); await again.context().close();
  });
  await step('D3 全館 95 折：訪客也適用；英文；切到海外付款不折並說明', async () => {
    await setConfig({max_unpaid_per_buyer: 9}); await sale({}); for (const lang of ['en', 'zh']) {
      const page = await newPage([{id: P.normal, qty: 2}], {lang}); await waitTotal(page, 'NT$ 950'); assert.match((await total(page)).replace(/\s+/g, ' '), lang === 'zh' ? /原價 NT\$ 1,000 全館 95 折 −NT\$ 50 應付 NT\$ 950/ : /Original price NT\$ 1,000 Storewide 5% off −NT\$ 50 Amount due NT\$ 950/);
      await noOverflow(page); await shot(page, 'D3-site-' + lang); if (lang === 'zh') { await openOther(page); await page.check('input[name=payment_method][value=wise]'); assert.match(await total(page), /商品合計 NT\$ 1,000[\s\S]*海外付款不會自動折扣/); await page.click('#twMethods >> nth=0').catch(() => {}); await page.check('input[name=payment_method][value=bank]'); assert.match(await total(page), /950/); await fill(page); await submit(page); assert.match(await page.innerText('#payInfo'), /應付金額：NT\$ 950/); assert.equal((await orderRow()).total, 950); }
      await page.context().close(); }
  });
  await step('D4 結帳途中折扣變動：不成立、不自動重送，換成新金額，再按一次才下單', async () => {
    const page = await newPage([{id: P.methods, qty: 1}]); await waitTotal(page, 'NT$ 114'); await fill(page); const before = (await q('select count(*)::int n from orders'))[0].n; await sale({percent: 10});
    await page.waitForFunction(() => !document.querySelector('#submit').disabled); await page.click('#submit'); await page.waitForSelector('#emailConfirm[open]'); await page.click('#emailOk'); await page.waitForFunction(() => /折扣剛才有變動/.test(document.querySelector('#message').textContent), null, {timeout: 10000});
    assert.match(await page.innerText('#message'), /還沒有下單.*應付 NT\$ 108（剛才顯示 NT\$ 114）/); assert.match(await total(page), /108/); assert.equal((await q('select count(*)::int n from orders'))[0].n, before); await shot(page, 'D4-changed');
    await submit(page); assert.equal((await orderRow()).total, 108); await page.context().close();
  });
  await step('D5 兩個裝置同時開著同一張個人折扣：先送的用掉，後送的要重新確認，不會兩張都折', async () => {
    await disc('issue', {id: crypto.randomUUID(), user_id: discMember, kind: 'percent', value: 50, expires_at: null, reason: '補償'});
    const a = await memberPage([{id: P.methods, qty: 1}]), b = await memberPage([{id: P.methods, qty: 1}]); for (const p of [a, b]) { await waitTotal(p, 'NT$ 60').catch(async e => { throw new Error((p === a ? 'a ' : 'b ') + await total(p)); }); await p.check('input[name=payment_method][value=bank]'); await p.check('input[name=accepted_terms]'); }
    await submit(a); assert.equal((await orderRow()).total, 60);
    await b.waitForFunction(() => !document.querySelector('#submit').disabled); await b.click('#submit'); await b.waitForSelector('#emailConfirm[open]'); await b.click('#emailOk'); await b.waitForFunction(() => /折扣剛才有變動/.test(document.querySelector('#message').textContent), null, {timeout: 10000}); assert.match(await total(b), /全館 9 折[\s\S]*108/);
    await a.context().close(); await b.context().close();
  });
  await step('D6 商店頁全館說明：9 種語言、320–1280 不超出；自填文字只在中文；關閉後不見', async () => {
    for (const lang of ['zh', 'en', 'ja', 'ko', 'vi', 'th', 'id', 'es', 'pt']) { const page = await newPage([{id: P.normal, qty: 1}], {lang, start: '/shop.html'}); await page.waitForSelector('#siteDiscount'); const text = await page.innerText('#siteDiscount');
      assert.match(text, lang === 'zh' ? /週年慶感謝祭[\s\S]*全館 9 折/ : /10\s?%/); if (lang !== 'zh') assert.doesNotMatch(text, /週年慶|全館/); assert.doesNotMatch(text, /[{}]/);
      for (const width of [320, 390, 768, 1280]) { await page.setViewportSize({width, height: 900}); await page.waitForTimeout(80); await noOverflow(page); } if (lang === 'zh') { await page.setViewportSize({width: 390, height: 844}); if (shots) await page.screenshot({path: path.join(shots, 'D6-shop.png')}); await page.selectOption('#language', 'ja').catch(() => {}); await page.waitForFunction(() => !/全館/.test(document.querySelector('#siteDiscount').textContent)); } await page.context().close(); }
    const st = await disc('status'); await disc('save_site', {version: st.version, enabled: false}); const off = await newPage(null, {start: '/shop.html'}); await off.waitForSelector('#selfOrderNotice:not([hidden])'); assert.equal(await off.locator('#siteDiscount').count(), 0); await off.context().close();
  });

  await browser.close(); server.close();
  const fail = results.filter(r => r[0] === 'FAIL');
  console.log(`\n${results.length - fail.length}/${results.length} passed`);
  process.exit(fail.length || results.length !== GROUPS[group].length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
