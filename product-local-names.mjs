// 日文、韓文的商品顯示名稱。只改畫面，不改商品資料、訂單、後台，也不改傳給 LINE 的文字。
// 寶可夢名：pokemon-names.mjs 的官方名。活動、背景名：只收 Pokémon GO 官網日文／韓文頁查得到的寫法（2026-12-26 核對，出處見 docs/PRODUCT-NAMES-JA-KO-20261226.md）。
// 查不到官方寫法的活動、裝扮名保留英文，不自己翻。新增詞之前先查官網，null＝那個語言查不到。
import {SEARCH_SPECIES_NAMES} from './search-species-names.mjs';
import {localPokemonName} from './pokemon-names.mjs';

const INDEX={ja:0,ko:1};
// 活動、背景名稱：[英文（可帶年份 $Y）, 日文, 韓文]
const events=()=>[
 ['Dark Skies','紫黒の空','자흑의 하늘'],
 ['Into the Wild $Y','ワイルドウィーク$Y','와일드 위크 $Y'],
 ['GO Wild Area $Y Global','GO ワイルドエリア$Y：グローバル','GO 와일드 에리어 $Y: 글로벌'],
 ['GO Wild Area $Y','GO ワイルドエリア$Y','GO 와일드 에리어 $Y'],
 ['GO Fest $Y Global','GO Fest $Y：グローバル','GO Fest $Y: 글로벌'],
 ['Ancients Recovered','過去の残像','과거의 잔상'],
 ['Community Day $Y','コミュニティ・デイ$Y','커뮤니티 데이 $Y'],
 ['Delightful Days','楽しい日々','즐거운 날들'],
 ['Hatch Day','ふかの日','부화데이'],
 ['Pokémon Concierge','ポケモンコンシェルジュ','포켓몬 컨시어지'],
 ['Pokémon Horizons','テレビアニメコラボ','애니메이션 콜라보'],
 ['Pokémon Pokopia','ぽこ あ ポケモン',null],
 ['PokéPark KANTO','ポケパーク カントー',null],
 ['ANA Pokémon Jet','ANA ポケモンジェット',null],
 ['Pokémon Astronomical Observatory $Y','ポケモン天文台$Y',null],
 ['Pokémon Center $Y','ポケモンセンター$Y',null],
 ["Professor Willow's Assistant",'ウィロー博士の助手','윌로우박사의 조수'],
 ['Pokémon Champions Celebration $Y','『Pokémon Champions』コラボイベント$Y','「Pokémon Champions」 콜라보 이벤트 $Y'],
 ['World Championships $Y','ポケモンワールドチャンピオンシップス$Y','포켓몬 월드챔피언십$Y'],
 ['$Y World Championships San Francisco','ポケモンワールドチャンピオンシップス$Y サンフランシスコ','포켓몬 월드챔피언십$Y 샌프란시스코'],
 ['San Francisco','サンフランシスコ','샌프란시스코'],
 ['Pokémon GO 9th Anniversary','Pokémon GO 9周年記念','Pokémon GO 9주년 기념'],
 ['Pokémon GO 10th Anniversary','Pokémon GO 10周年記念','Pokémon GO 10주년 기념'],
 ['Tokyo GO Stamp Rally $Y','東京 GOスタンプラリー$Y','도쿄 GO스탬프랠리 $Y'],
 ['Tokyo GO Stamp Rally','東京 GOスタンプラリー','도쿄 GO스탬프랠리'],
 ['Sendai Stamp Rally','仙台 GOスタンプラリー','센다이 GO스탬프랠리'],
 ['Mexico City Stamp Rally','メキシコシティ GOスタンプラリー','멕시코시티 GO스탬프랠리'],
 ['Nagasaki','長崎','나가사키'],
 ['Mega','メガシンカ','메가진화'],
 ['Pyeongchang Winter Festival $Y',null,'평창송어축제 $Y'],
 ['Yeouido Cherry Blossom Festival $Y',null,'영등포 여의도 봄꽃축제 $Y'],
 ['FC Seoul $Y',null,'FC서울 $Y'],
 ['Dynamax','ダイマックス','다이맥스'],
 ['Gigantamax','キョダイマックス','거다이맥스'],
 // 日本職棒 12 隊：官網只有日文名。
 ...Object.entries({'Yomiuri Giants':'読売ジャイアンツ','Tohoku Rakuten Golden Eagles':'東北楽天ゴールデンイーグルス','Hanshin Tigers':'阪神タイガース','Hiroshima Toyo Carp':'広島東洋カープ','Fukuoka SoftBank Hawks':'福岡ソフトバンクホークス','Saitama Seibu Lions':'埼玉西武ライオンズ','Orix Buffaloes':'オリックス・バファローズ','Chiba Lotte Marines':'千葉ロッテマリーンズ','Yokohama DeNA BayStars':'横浜DeNAベイスターズ','Tokyo Yakult Swallows':'東京ヤクルトスワローズ','Hokkaido Nippon-Ham Fighters':'北海道日本ハムファイターズ','Chunichi Dragons':'中日ドラゴンズ'}).map(([en,ja])=>['NPB '+en,ja,null]),
 // 人孔蓋：日文「ポケふた」；韓文官網沿用英文。
 ...'Hokkaido 北海道,Aomori 青森,Iwate 岩手,Miyagi 宮城,Akita 秋田,Yamagata 山形,Fukushima 福島,Ibaraki 茨城,Tochigi 栃木,Gunma 群馬,Saitama 埼玉,Chiba 千葉,Tokyo 東京,Kanagawa 神奈川,Niigata 新潟,Toyama 富山,Ishikawa 石川,Fukui 福井,Yamanashi 山梨,Nagano 長野,Gifu 岐阜,Shizuoka 静岡,Aichi 愛知,Mie 三重,Shiga 滋賀,Kyoto 京都,Osaka 大阪,Hyogo 兵庫,Nara 奈良,Wakayama 和歌山,Tottori 鳥取,Shimane 島根,Okayama 岡山,Hiroshima 広島,Yamaguchi 山口,Tokushima 徳島,Kagawa 香川,Ehime 愛媛,Kochi 高知,Fukuoka 福岡,Saga 佐賀,Nagasaki 長崎,Kumamoto 熊本,Oita 大分,Miyazaki 宮崎,Kagoshima 鹿児島,Okinawa 沖縄'.split(',').map(x=>x.split(' ')).map(([en,ja])=>[en+' Pokelids','ポケふた '+ja,null]),
];
// 括號裡的條件：性別、尺寸、球種、樣子、套組。
const details=()=>[
 ['Male','オス','수컷'],['Female','メス','암컷'],
 ['Master Ball','マスターボール','마스터볼'],['Master Balls','マスターボール','마스터볼'],['Premier Ball','プレミアボール','프리미어볼'],['Safari Ball','サファリボール','사파리볼'],
 ['Special Background','スペシャル背景','스페셜 배경'],
 ['Non-Shiny','色違いではない','색이 다르지 않음'],
 ['Low Key Form','ローなすがた','로우한 모습'],['Amped Form','ハイなすがた','하이한 모습'],
 ['Spring Form','はるのすがた','봄의 모습'],['Winter Form','ふゆのすがた','겨울의 모습'],['Antique Form','しんさくフォルム',null],['Phony Form','がんさくフォルム',null],
 ['Pop Star','アイドル','아이돌'],['Rock Star','ハードロック','하드록'],
 ['Modern Jacket','ジャケット','재킷'],["Friede's Goggles",'フリードのゴーグル','프리드의 고글'],['Dragon Ascent','ガリョウテンセイ','화룡점정'],
 ['Team Valor Candela Background','チームヴァーラー キャンデラ 背景','팀 발로 칸델라 배경'],['Team Instinct Spark Background','チームインスティンクト スパーク 背景','팀 인스팅트 스파크 배경'],['Team Mystic Blanche Background','チームミスティック ブランシェ 背景','팀 미스틱 블랑쉬 배경'],['Pokémon GO Lab. Background','Pokémon GO Lab. 背景','Pokémon GO Lab. 배경'],
 ['3 Team Leader Background Set','チームリーダー背景3種セット','팀 리더 배경 3종 세트'],
 ['Minato','港区',null],['Shinagawa','品川区',null],['Koto','江東区',null],
 ['Premier Ball Set','プレミアボール セット','프리미어볼 세트'],
 ['$N Pokémon Set','$N匹セット','$N마리 세트'],['$N Pokémon','$N匹','$N마리'],['Random Ball','ボールはランダム','볼 랜덤'],['$N Location Background Set','ロケーション背景$N種セット','로케이션 배경 $N종 세트'],
 ['$N Evolutions','進化$N種','진화 $N종'],['$N Designs','$N種','$N종'],['$N Special Backgrounds','スペシャル背景$N種','스페셜 배경 $N종'],
 ['$N Master Ball Set','マスターボール $N匹セット','마스터볼 $N마리 세트'],['$N Premier Ball Set','プレミアボール $N匹セット','프리미어볼 $N마리 세트'],
];
// 裝扮：官網同一句英文，不同寶可夢的日韓寫法不一樣（例如 Pokémon Halloween costume），所以要連寶可夢一起對。
const costumes={
 'Pikachu|Halloween Hat and Capelet':['ハロウィン ハットとケープ','핼러윈 해트와 케이프'],
 'Zubat|Halloween Top Hat':['ハロウィン トップハット','핼러윈 톱 해트'],
 'Sinistea|Bow':['リボン','리본'],
 'Piplup|Halloween Mischief Costume':['ハロウィンいたずら飾り','핼러윈 기념 모자'],
 'Drifblim|Halloween Mischief Costume':['ハロウィンいたずら飾り','핼러윈 기념 모자'],
 'Rowlet|Pokémon Halloween Costume':['ハロウィン衣装','핼러윈 의상'],
 'Froakie|Pokémon Halloween Costume':['ハロウィン 魔女の帽子','핼러윈 마녀모자'],
 'Pikachu|Orange Hanbok Korea':[null,'주황색 한복'],
 // 2026-08-05 官網：日文 ワールドチャンピオンシップス 2026「ピカチュウ」、韓文 WCS 피카츄(2026)。
 'Pikachu|World Championships 2026':['ワールドチャンピオンシップス 2026「ピカチュウ」','WCS 피카츄(2026)'],
};
function costume(who,text,lang,i){const [,name,more]=/^(.+?)(?: \(([^()]+)\))?$/.exec(text)??[],out=costumes[who+'|'+name]?.[i];return out?out+(more?paren(lang,more.split(', ').map(x=>detail(x,i)||x).join(lang==='ja'?'・':', ')):''):''}
const KEEP=/^(XX[SL]|XS|XL|LV\. ?\d+|Lv\. ?\d+)$/;
const SUFFIX=[[' Special Background',' スペシャル背景',' 스페셜 배경'],[' Location Background',' ロケーション背景',' 로케이션 배경'],[' Background',' 背景',' 배경']];
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const compile=rows=>rows.map(([en,...names])=>[new RegExp('^'+escape(en).replace('\\$Y','(20\\d\\d)').replace('\\$N','(\\d+)')+'$'),names]);
let RULES;
function lookup(kind,text,i){
 RULES??={events:compile(events()),details:compile(details())};
 for(const [re,names] of RULES[kind]){const m=re.exec(text);if(m)return names[i]==null?'':names[i].replace(/\$[YN]/,m[1]??'')}
 return '';
}
function event(text,i){
 const direct=lookup('events',text,i);if(direct)return direct;
 for(const [en,...names] of SUFFIX)if(text.endsWith(en)){const base=lookup('events',text.slice(0,-en.length),i);return base&&base+names[i]}
 return '';
}
const detail=(text,i)=>KEEP.test(text)?text:/^Level \d+$/.test(text)?text.replace('Level ','Lv.'):lookup('details',text,i);
let dexByName;
const speciesName=(en,lang)=>{dexByName??=new Map(SEARCH_SPECIES_NAMES.flatMap((row,dex)=>row?.[1]?[[row[1],dex]]:[]));const dex=dexByName.get(en);return dex?localPokemonName(dex,lang):''};
const paren=(lang,s)=>lang==='ja'?'（'+s+'）':' ('+s+')';
const LEAD=[['Gigantamax ','キョダイマックス','거다이맥스 '],['Dynamax ','ダイマックス','다이맥스 ']],SEASON={Spring:['はるのすがた','봄의 모습'],Winter:['ふゆのすがた','겨울의 모습']};
// 一隻寶可夢：「(Shiny) (Dynamax) (裝扮) 名字 (尺寸)」。裝扮沒有官方名就用英文放在括號裡。
function pokemon(text,lang,i){
 if(/[(),&/]/.test(text))return '';
 let rest=text,front='',size='';const notes=[];
 if(rest.startsWith('Shiny ')){front=['色違いの','색이 다른 '][i];rest=rest.slice(6)}
 for(const [en,...names] of LEAD)if(rest.startsWith(en)){front+=names[i];rest=rest.slice(en.length);break}
 const m=/^(.+) (XX[SL])$/.exec(rest);if(m){rest=m[1];size=m[2]}
 const words=rest.split(' ');let name=speciesName(rest,lang);
 for(let n=1;!name&&n<words.length;n++){
  const tail=words.slice(n).join(' '),head=words.slice(0,n).join(' ');
  if(name=speciesName(tail,lang)){
   if(head==="Professor Willow's Assistant")name=event(head,i)+(i?' ':'')+name;
   else if(head==='Snowflake Beanie'&&lang==='ko')name='눈송이 비니의 '+name;
   else notes.push(SEASON[head]&&tail==='Deerling'?SEASON[head][i]:head);
  }else if(name=speciesName(words.slice(0,-n).join(' '),lang))notes.push(words.slice(-n).join(' '));
 }
 if(!name)return '';
 if(size)notes.push(size);
 return front+name+(notes.length?paren(lang,notes.join(lang==='ja'?'・':', ')):'');
}
function base(text,lang,i){
 const one=event(text,i)||pokemon(text,lang,i)||detail(text,i);if(one)return one;
 const many=text.split(/, | & | \/ /);if(many.length<2)return '';
 const more=many.at(-1)==='More',parts=more?many.slice(0,-1):many;
 const names=parts.map(x=>pokemon(x,lang,i));if(!names.every(Boolean))return '';
 const joined=names.join(lang==='ja'?'・':', ');return more?joined+(lang==='ja'?'など':' 등'):joined;
}
function segment(text,lang,i){
 const whole=base(text,lang,i);if(whole)return whole;
 const m=/^(.+?) \(([^()]+)\)$/.exec(text);if(!m)return text;
 const official=costumes[m[1]+'|'+m[2]]?.[i];if(official)return official;
 const head=base(m[1],lang,i),items=m[2].split(', ').map(x=>detail(x,i)||x),note=paren(lang,items.join(lang==='ja'?'・':', '));
 return (head||m[1])+note;
}
const cache=/* @__PURE__ */new Map();
// 逐段換成當地語言（完全對不到就回空字串）。搜尋用這個版本，換了一部分也找得到。
const LOCAL=/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
function translate(nameEn,lang){
 const i=INDEX[lang],text=String(nameEn??'').trim();if(i===undefined||!text)return '';
 const key=lang+text;if(cache.has(key))return cache.get(key);
 const out=text.split(' - ').map((x,n,all)=>n&&costume(all[0],x,lang,i)||segment(x,lang,i)).join(' - '),value=LOCAL.test(out)?out:'';
 cache.set(key,value);return value;
}
// 剩下的英文是活動或裝扮的專有名稱可以留；一般說明（背景、套組、服裝、幾種）只換一半會讀不通。
const PLAIN=/\b(Backgrounds?|Sets?|Costumes?|Species|Forms?|with|Not Shiny)\b/i;
const readable=out=>LOCAL.test(out.split(' - ')[0])&&!PLAIN.test(out);
// 畫面用的名稱：讀得通才用，否則回空字串，整個名稱維持英文。
export function localProductName(nameEn,lang){const out=translate(nameEn,lang);return out&&readable(out)?out:''}
// 名稱維持英文時的小字：只給當地的寶可夢名。
export function localPokemonHint(nameEn,lang){const out=translate(nameEn,lang),lead=out.split(' - ')[0].replace(/[（(][^）)]*[A-Za-z]{3}[^）)]*[）)]/,'').trim();return out&&!readable(out)&&LOCAL.test(lead)&&!/[A-Za-z]{3}/.test(lead)?lead:''}
// 搜尋用：日文、韓文名稱都能找到同一件商品。
export const localProductNames=p=>[translate(p?.name_en,'ja'),translate(p?.name_en,'ko')].filter(Boolean);
