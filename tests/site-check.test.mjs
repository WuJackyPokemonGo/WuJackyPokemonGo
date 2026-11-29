import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// 發布前檢查在目前的檔案上必須通過（部署 workflow 會跑同一支程式，失敗就不部署）
test('發布前檢查通過：資料 JSON、打包檔、版本號、後台頁面、背景筆數',()=>{
 const r=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/check-site.mjs',import.meta.url))],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
});

// 2026-11-29：首頁拆成四頁後，商品目錄搬到 shop.html；檢查必須涵蓋四個前台頁面與首頁打包檔
test('發布前檢查涵蓋四個前台頁面與 landing 打包檔',async()=>{
 const {readFile}=await import('node:fs/promises');
 const src=await readFile(new URL('../scripts/check-site.mjs',import.meta.url),'utf8');
 for(const page of ['index.html','shop.html','backgrounds.html','map.html'])assert.ok(src.includes(`'${page}'`),page);
 assert.match(src,/'storefront','backgrounds','cloud-admin','landing'/);
 assert.match(src,/沒有任何網頁引用 assets\/storefront\.bundle\.js/);
});
