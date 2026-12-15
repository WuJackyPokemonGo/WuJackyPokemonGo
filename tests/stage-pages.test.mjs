import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isPublished, publishedFiles, stage, EXCLUDED_DIRS } from '../scripts/stage-pages.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

test('內部文件與原始碼不公開到正式站', () => {
  for (const p of ['PROGRESS.md', 'README.md', 'package.json', 'package-lock.json', '.gitignore',
    'docs/AUTOMATIONS.md', 'scripts/check-site.mjs', 'tests/guide-page.test.mjs',
    'supabase/functions/members/index.ts', '.github/workflows/deploy-pages.yml']) {
    assert.equal(isPublished(p), false, p);
  }
});

test('網站檔案照常公開（含後台執行時讀取的 data/）', () => {
  for (const p of ['index.html', 'shop.html', 'guide.html', 'admin.html', '404.html', '.nojekyll', 'robots.txt',
    'sitemap.xml', 'favicon.ico', 'storefront.mjs', 'crm-ui.mjs', 'data/crm-nicknames.txt',
    'data/catalog-snapshot.json', 'assets/storefront.bundle.js', 'p/0010baf1-d73b-451e-a989-5aec6e55d2f1.html', 'bg/BG-0001.html', 'zh/index.html']) {
    assert.equal(isPublished(p), true, p);
  }
});

test('公開的頁面與程式不引用被排除的檔案', () => {
  const files = publishedFiles(root).filter((f) => /\.(html|mjs|js|css)$/.test(f) && !f.startsWith('assets/'));
  const bad = /["'`(](?:\.?\/)?(?:docs|scripts|supabase|tests)\/[A-Za-z0-9_-]|["'`(](?:\.?\/)?(?:PROGRESS|README)\.md|["'`(](?:\.?\/)?package(?:-lock)?\.json/;
  // 略過整行註解、/* */ 與 <!-- --> 區塊註解，只看會在執行時用到的內容
  const code = (f) => readFileSync(join(root, f), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '')
    .split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
  const hits = files.filter((f) => bad.test(code(f)));
  assert.deepEqual(hits, []);
});

test('stage 只複製公開檔案', () => {
  const dest = mkdtempSync(join(tmpdir(), 'stage-pages-'));
  try {
    const files = stage(root, dest);
    assert.ok(files.length > 1000);
    assert.ok(existsSync(join(dest, 'index.html')));
    assert.ok(existsSync(join(dest, '.nojekyll')));
    assert.ok(!existsSync(join(dest, 'PROGRESS.md')));
    for (const dir of EXCLUDED_DIRS) assert.ok(!existsSync(join(dest, dir)), dir);
    assert.ok(!readdirSync(dest).includes('node_modules'));
  } finally {
    rmSync(dest, { recursive: true, force: true });
  }
});
