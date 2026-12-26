// 部署前把「網站要用的檔案」複製到 _site/，GitHub Pages 只上傳 _site/。
// 內部資料夾與文件（進度紀錄、文件、測試、建置腳本、Supabase 原始碼／SQL、npm 設定）不公開到 wujacky.com。
// 只複製 git 追蹤中的檔案，所以 node_modules、.env 等未追蹤檔永遠不會上傳。
// 用法：node scripts/stage-pages.mjs [輸出資料夾，預設 _site]
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { imageURL } from '../storefront-service.mjs';
import { sortStorefrontManual } from '../product-sort-groups.mjs';
import { checkAllProducts, injectAllProducts } from './all-products-list.mjs';
import { checkCatalogData, injectCatalogData } from './catalog-jsonld.mjs';

export const EXCLUDED_DIRS = ['.github/', 'docs/', 'scripts/', 'supabase/', 'tests/'];
export const EXCLUDED_FILES = ['PROGRESS.md', 'README.md', 'package.json', 'package-lock.json', '.gitignore'];

export function isPublished(path) {
  if (EXCLUDED_FILES.includes(path)) return false;
  return !EXCLUDED_DIRS.some((dir) => path.startsWith(dir));
}

export function publishedFiles(root) {
  const out = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return out.split('\0').filter(Boolean).filter(isPublished);
}

export function stage(root, dest) {
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  const files = publishedFiles(root);
  for (const file of files) {
    const target = join(dest, file);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(root, file), target);
  }
  stampAllProducts(root, dest);
  return files;
}

// 推薦排序第一件的商品圖先載，不用等程式和目錄。和商品卡用同一個排序、同一個網址；第一件沒有圖就不加。
export function preloadFirstPhoto(html, snapshot) {
  const first = sortStorefrontManual([...snapshot.products])[0], path = first?.images?.[0]?.path, url = path ? imageURL(path) : '';
  if (!url) return html;
  const at = html.indexOf('<link rel="stylesheet"');
  if (at < 0) throw new Error('shop.html 找不到樣式連結，無法加上首圖預載');
  return html.slice(0, at) + `<link rel="preload" as="image" href="${url.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" fetchpriority="high">` + html.slice(at);
}

// 商品目錄的「上架中商品清單」在這裡從同一批快照產生；和快照不一致就丟錯，這次不部署，正式站維持上一版。
export function stampAllProducts(root, dest) {
  const snapshot = JSON.parse(readFileSync(join(dest, 'data/catalog-snapshot.json'), 'utf8'));
  const html = injectCatalogData(preloadFirstPhoto(injectAllProducts(readFileSync(join(root, 'shop.html'), 'utf8'), snapshot), snapshot), snapshot);
  const problems = [...checkAllProducts(html, snapshot), ...checkCatalogData(html)];
  if (problems.length) throw new Error('上架中商品清單與快照不一致：\n- ' + problems.join('\n- '));
  writeFileSync(join(dest, 'shop.html'), html);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const dest = resolve(root, process.argv[2] || '_site');
  const files = stage(root, dest);
  for (const must of ['index.html', 'shop.html', '.nojekyll', 'robots.txt', 'sitemap.xml', 'favicon.ico']) {
    if (!files.includes(must)) { console.error(`stage-pages: 缺少必要檔案 ${must}`); process.exit(1); }
  }
  console.log(`stage-pages: 已複製 ${files.length} 個檔案到 ${dest}`);
}
