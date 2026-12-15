// 部署前把「網站要用的檔案」複製到 _site/，GitHub Pages 只上傳 _site/。
// 內部資料夾與文件（進度紀錄、文件、測試、建置腳本、Supabase 原始碼／SQL、npm 設定）不公開到 wujacky.com。
// 只複製 git 追蹤中的檔案，所以 node_modules、.env 等未追蹤檔永遠不會上傳。
// 用法：node scripts/stage-pages.mjs [輸出資料夾，預設 _site]
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  return files;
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
