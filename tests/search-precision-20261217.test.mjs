import test from 'node:test';
import assert from 'node:assert/strict';
import {searchMatch} from '../storefront-service.mjs';

const fixture = [
  ['0025','超夢-十週年紀念全球調查（隨機球種）','Mewtwo (Random Ball)',150],
  ['0026','超夢-十週年紀念全球調查（大師球種）','Mewtwo (Master Ball)',150],
  ['0027','超夢-十週年紀念全球調查（XXL）','Mewtwo (XXL)',150],
  ['0277','超夢-十週年紀念全球調查（XXS）','Mewtwo (XXS)',150],
  ['0345','寶貝龍-冠軍色背','Bagon - Champion Background',371,['非大師球','Non-Master Ball']],
  ['0326','寶貝龍-冠軍色背（大師球）','Bagon - Champion Background (Master Ball)',371],
  ['0350','冠軍色背六種各一（大師球）','Champion Background Set (Master Balls)',26,['寶貝龍','Bagon','火斑喵','Litten'],'套組含異色寶貝龍、火斑喵、涼脊龍、雷丘、轟擂金剛猩、烈咬陸鯊各一隻，六隻皆為大師球。',[26,371,445,725,812,996]],
  ['0351','冠軍色背六種各一','Champion Background Set',26,['寶貝龍','Bagon','Random Ball Types','隨機球'],'',[26,371,445,725,812,996]],
  ['0378','夜巡靈-墨西哥亡靈節（XXS・母）','Duskull (XXS, Female)',355,['母','Female']],
  ['0379','夜巡靈-墨西哥亡靈節（XXL・公）','Duskull (XXL, Male)',355,['公','Male']],
  ['0380','拉普拉斯-仙台集章（XXS・公）','Lapras (XXS, Male)',131],
  ['0066','耿鬼（超極巨化）','Gigantamax Gengar',94,['XXL耿鬼','XXS耿鬼']],
  ['0247','皮卡丘-動畫地平線（XS・母・大師球）','Pikachu (XS, Female, Master Ball)',25],
  ['0177','皮卡丘-公路之旅曼徹斯特','Pikachu - Manchester Road Trip',25,['英國','2025','25']],
  ['0141','帝牙盧卡（極巨化）-曠野地帶2026全球（白球）','Dialga (Premier Ball)',483,['紀念球','Premier Ball','白球']],
  ['0024','木守宮－英國國民信託（27款套組）','Treecko',252,['0252','UK']],
  ['0246','組合包4','Bundle 4',null,[],'✨ 全色違，共 6 隻\n・毛辮羊（母，紫黑背景）× 1\n・超極巨化耿鬼 × 1\n・木守宮（英國國民信託）× 2\n・來悲茶（蝴蝶結裝扮）× 1\n・嗡蝠（裝扮款，XXL）× 1\n\n📦 所有寶可夢均在同一個帳號內（共 1 個帳號）',[]],
].map(([number,name,name_en,dex,aliases=[],description='',dex_numbers=[dex]])=>({
  sku:'WJ-'+number,name,name_en,dex,dex_numbers,aliases,description,
  tags:/XX[SL]/.test(name+description)?['XXL/XXS 特殊尺寸']:[],
}));

const checks=[
  [['超夢 紀念球','紀念球 超夢','超夢紀念球','Mewtwo Premier Ball','ミュウツー プレミアボール'],[]],
  [['紀念球','Premier Ball','プレミアボール'],['0141']],
  [['大師球 超夢','Mewtwo Master Ball','ミュウツー マスターボール'],['0026']],
  [['超夢 隨機球','Mewtwo Random Ball'],['0025']],
  [['寶貝龍 大師球','寶貝龍大師球','Bagon Master Ball','タツベイ マスターボール'],['0326','0350']],
  [['寶貝龍 非大師球','Bagon Non-Master Ball'],['0345']],
  [['隨機球','Random Ball'],['0025','0351']],
  [['大師球 非大師球','大師球 隨機球','XXL XXS'],[]],
  [['超夢 XXS','XXS Mewtwo'],['0277']],
  [['超夢 XXL','ミュウツー XXL'],['0027']],
  [['夜巡靈 XXL 母','Duskull XXS male','拉普拉斯 XXL','ラプラス XXL','耿鬼 XXL','耿鬼 XXS'],[]],
  [['夜巡靈 XXS 母','Duskull XXS female'],['0378']],
  [['夜巡靈 XXL 公','Duskull XXL male'],['0379']],
  [['#025 大師球','025 大師球','25 大師球','＃００２５　大師球','Master Ball 25'],['0247']],
  [['公路之旅'],['0177']],
  [['#2025','#52','WJ-0027 XXS'],[]],
  [['WJ0027','WJ-0027'],['0027']],
  [['#252 英國','252 英國','0252 英國','木守宮','Treecko','キモリ'],['0024','0246']],
  [['木守宮 XXL','Treecko XXL','キモリ XXL','#252 XXL','毛辮羊 XXL','母 XXL','皮卡丘 XXS'],[]],
  [['嗡蝠 XXL','Noibat XXL','オンバット XXL','#714 XXL','木守宮 同帳'],['0246']],
];
for(const [queries,expected] of checks) {
  for(const q of queries) test('搜尋精準度：'+q,()=>{
    const ids=fixture.filter(p=>searchMatch(p,q)).map(p=>p.sku.slice(3)).sort();
    assert.deepEqual(ids,expected);
  });
}


const sample=(name,name_en,dex,extra={})=>({sku:'WJ-9999',name,name_en,dex,dex_numbers:dex?[dex]:[],aliases:[],tags:[],description:'',...extra});
test('two entries of the same species are not merged into one invented variant',()=>{
 const p=sample('組合包3','Bundle 3',null,{tags:['色違','背景','皮卡丘'],description:'全色違，共 4 隻\n・烈空坐（水墨背景）× 1\n・烈空坐（紅球，Lv. 15）× 1\n・皮卡丘（洛杉磯背景）× 1\n・水水獺（公，紅球，藍隊背景）× 1\n☄️ 烈空坐另附隕石 1 顆\n📦 所有寶可夢均在同一個帳號內（共 1 個帳號）'});
 for(const q of ['烈空坐 紅球','Rayquaza Poke Ball','レックウザ モンスターボール','烈空坐 水墨','皮卡丘 洛杉磯','水水獺 公 紅球','#501 紅球','烈空坐 同帳'])assert.ok(searchMatch(p,q),q);
 for(const q of ['烈空坐 水墨 紅球','烈空坐 紅球 水墨','皮卡丘 紅球','#25 紅球','烈空坐 公 紅球','水水獺 洛杉磯 紅球','皮卡丘 藍隊'])assert.ok(!searchMatch(p,q),q);
});
test('ambiguous shared tags, conditional statements and conflicting names cannot confirm a specification',()=>{
 const unclear=sample('超夢-週年紀念','Mewtwo',150,{tags:['大師球','XXL/XXS 特殊尺寸'],aliases:['XXL','XXS'],description:'超夢如需大師球請先詢問。'});
 for(const q of ['超夢 大師球','超夢 隨機球','超夢 非大師球','超夢 XXL','超夢 XXS'])assert.ok(!searchMatch(unclear,q),q);
 const conflicting=sample('超夢（大師球）','Mewtwo (Premier Ball)',150);
 for(const q of ['超夢 大師球','超夢 紀念球','超夢 非大師球'])assert.ok(!searchMatch(conflicting,q),q);
 const actual=sample('寶貝龍-冠軍色背（大師球）','Bagon (Master Ball)',371,{description:'異色寶貝龍（母），冠軍背景，大師球。實物如圖。'});
 assert.ok(searchMatch(actual,'寶貝龍 母 大師球'));
 assert.ok(!searchMatch(actual,'寶貝龍 公 大師球'));
 const noSpec=sample('冠軍色背八種各一','Champion Background Set',380,{dex_numbers:[380,381,485]});
 for(const q of ['拉帝亞斯 隨機球','拉帝亞斯 非大師球','拉帝亞斯 大師球'])assert.ok(!searchMatch(noSpec,q),q);
});
test('legacy numeric aliases remain supported, not numeric-year substrings',()=>{
 const p=sample('大阪萬博套組','Expo 2025 Osaka',1,{dex_numbers:undefined,aliases:['0001','0004','0007','0025','2025']});
 for(const q of ['#25','0007','０００４','#0007 万博'])assert.ok(searchMatch(p,q),q);
 for(const q of ['#2025','2025','#725','52','725 世博'])assert.ok(!searchMatch(p,q),q);
});
test('species with a numeral, compact Latin search and explicit dex context remain distinct',()=>{
 const p=sample('多邊獸2（XXL）','Porygon2 (XXL)',233);
 for(const q of ['多邊獸2 XXL','Porygon2 XXL','Porygon2XXL','#233 XXL'])assert.ok(searchMatch(p,q),q);
 assert.ok(!searchMatch(p,'#2 XXL'));
 const pika=sample('皮卡丘（大師球）','Pikachu (Master Ball)',25);
 for(const q of ['PikachuMasterBall','MasterBallPikachu','皮卡丘大師球','25 大師球','#25 ピカチュウ マスターボール'])assert.ok(searchMatch(pika,q),q);
 assert.ok(!searchMatch(pika,'#725 大師球'));
});
test('ordinary generic terms and a useful multilingual cherry example remain distinct from precise ball constraints',()=>{
 const p=sample('四季鹿（春季）-汝矣島櫻花節','Deerling - cherry blossom',585,{aliases:['櫻花','四季鹿'],tags:['色違','背景']});
 for(const q of ['櫻花四季鹿','cherry Deerling','桜 シキジカ','벚꽃 사철록'])assert.ok(searchMatch(p,q),q);
 for(const q of ['四季鹿 紀念球','Deerling XXL','交換','簡帳'])assert.ok(!searchMatch(p,q),q);
});
test('known white/Premier and explicit non-Master are not random or unknown',()=>{
 const p=sample('帝牙盧卡（白球）','Dialga (Premier Ball)',483);
 for(const q of ['白球','紀念球','Premier Ball','プレミアボール','非大師球'])assert.ok(searchMatch(p,q),q);
 for(const q of ['大師球','Master Ball','隨機球','Safari Ball'])assert.ok(!searchMatch(p,q),q);
});

test('question marks and unresolved specifications are not confirmed balls',()=>{
 for(const name of ['超夢（大師球待確認）','超夢（大師球？）','超夢（不含大師球）','超夢（球種未知，可能是大師球）','超夢（不是大師球）','超夢（大師球未定）','Mewtwo (Master Ball?)','Mewtwo (no Master Ball)','ミュウツー（マスターボール未確定）']){
  assert.ok(!searchMatch(sample(name,'Mewtwo',150),'超夢 大師球'),name);
 }
 const bundle=sample('組合包','Bundle',null,{description:'・超夢（大師球？）× 1\n・皮卡丘（大師球）× 1'});
 assert.ok(!searchMatch(bundle,'Mewtwo Master Ball'));
 assert.ok(searchMatch(bundle,'Pikachu Master Ball'));
});
test('a named member or uncertain ball in a set title is not evidence for every member',()=>{
 const pair=(name,name_en='Bundle',description='')=>sample(name,name_en,150,{dex_numbers:[150,25],description});
 for(const p of [pair('套組（超夢大師球）'),pair('組合包（大師球待確認）'),pair('套組','Bundle (Master Ball?)'),pair('套組','Bundle','兩隻皆為大師球？'),pair('套組','Bundle','兩隻皆為大師球待確認。')]){
  assert.ok(!searchMatch(p,'皮卡丘 大師球'),[p.name,p.name_en,p.description].join(' '));
 }
 for(const p of [pair('套組（大師球2隻套組）'),pair('套組','Bundle (2 Master Ball Set)'),pair('套組','Bundle','兩隻皆為大師球，其中一隻性別待確認。')]){
  assert.ok(searchMatch(p,'皮卡丘 大師球'));
 }
});
