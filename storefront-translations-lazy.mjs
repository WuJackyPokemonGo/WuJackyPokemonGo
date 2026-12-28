// 只載入目前語言的字典。打包時代替 storefront-translations.mjs（見 scripts/build-landing.mjs），對外的函式相同。
// 字典檔：assets/i18n/<語言>.json＝{labels:{中文:翻譯},one:{中文:單數寫法}}，由 storefront-translations.mjs 產生。
export const additionalLocales = ['ja', 'ko', 'vi', 'th', 'id', 'es', 'pt'];
const LIMIT = 6000; // 最多等 6 秒（含重試），之後先用中文
const loaded = new Map(), pending = new Map();
const has = (o, key) => Object.hasOwn(o, key);
const wait = ms => new Promise(done => setTimeout(done, ms));
export const localeURL = locale => new URL(`./i18n/${locale}.json?v=${__I18N_VERSION__}`, import.meta.url).href;
export const localeReady = locale => !additionalLocales.includes(locale) || loaded.has(locale);
async function read(locale, signal) {
 const reply = await fetch(localeURL(locale), {signal});
 if (!reply.ok) throw Error('HTTP ' + reply.status);
 const data = await reply.json();
 if (!data?.labels || !data.one) throw Error('字典格式不符');
 loaded.set(locale, data);
}
// 載入一種語言：成功回 true，失敗回 false（不丟錯誤）。失敗會再試一次；下次再選同一種語言會重新載入。
export function loadLocale(locale) {
 if (localeReady(locale)) return Promise.resolve(true);
 if (!pending.has(locale)) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), LIMIT);
  pending.set(locale, read(locale, stop.signal).catch(async () => {
   if (stop.signal.aborted) throw Error('逾時');
   await wait(400); await read(locale, stop.signal);
  }).then(() => true, () => false).finally(() => { clearTimeout(timer); pending.delete(locale) }));
 }
 return pending.get(locale);
}
export const translatedLabel = (key, locale) => { const d = loaded.get(locale); return d && has(d.labels, key) ? d.labels[key] : undefined };
export const singularLabel = (key, locale) => { const d = loaded.get(locale); return d && has(d.one, key) ? d.one[key] : undefined };
