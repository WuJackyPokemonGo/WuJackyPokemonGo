import test from 'node:test';import assert from 'node:assert/strict';import {pageStorage,storageBlocked} from '../page-storage.mjs';
test('瀏覽器封鎖網站資料：改用只在這一頁有效的儲存，不會出錯；沒封鎖就用原本的',()=>{
 const deny={configurable:true,get(){throw Error('blocked')}},had=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 try{Object.defineProperty(globalThis,'localStorage',deny);assert.equal(storageBlocked(),true);const s=pageStorage('localStorage');assert.equal(s.getItem('a'),null);s.setItem('a',1);assert.equal(s.getItem('a'),'1');s.removeItem('a');assert.equal(s.getItem('a'),null);
  const real={getItem:()=>null};Object.defineProperty(globalThis,'localStorage',{configurable:true,value:real});assert.equal(storageBlocked(),false);assert.equal(pageStorage('localStorage'),real)}
 finally{if(had)Object.defineProperty(globalThis,'localStorage',had);else delete globalThis.localStorage}});
