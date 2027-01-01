// 測試用的假商店原本接 PGlite；這裡換成真的 PostgreSQL。pg 套件裝在 run.sh 的暫存資料夾。
import {pathToFileURL} from 'node:url';
export async function resolve(s,c,n){return s==='@electric-sql/pglite'?{url:new URL('./shim.mjs',import.meta.url).href,shortCircuit:true}:s==='pg'?n(s,{...c,parentURL:pathToFileURL(process.env.RACE_TMP+'/x.mjs').href}):n(s,c)}
