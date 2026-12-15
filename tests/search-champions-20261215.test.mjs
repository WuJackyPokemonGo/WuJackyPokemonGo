import test from 'node:test';
import assert from 'node:assert/strict';
import {searchMatch} from '../storefront-service.mjs';
import {matchesSearchText} from '../search-text.mjs';

const champion={sku:'WJ-0369',name:'拉帝亞斯-冠軍色背',name_en:'Latias - Champion Background',tags:['色違','背景'],aliases:['Champion Background','冠軍色背','Latias']};
const worlds={sku:'WJ-0249',name:'皮卡丘（國王）-2026世界錦標賽舊金山背景',name_en:'Pikachu - 2026 World Championships San Francisco Background',tags:['色違','背景'],aliases:['WCS','Worlds','世界錦標賽']};
const plain={sku:'WJ-0001',name:'皮卡丘',name_en:'Pikachu',tags:['色違'],aliases:['Pikachu']};

test('搜「Champions」會找到冠軍色背（英文名稱是單數 Champion）',()=>{
 for(const q of ['Champions','champions','CHAMPIONS','Champions Latias','Pokémon Champions','Pokemon Champions','PokémonChampions','pokemon champions latias','冠軍背卡','冠軍背景'])assert.ok(searchMatch(champion,q),q);
 assert.ok(matchesSearchText(['Latias - Champion Background'],'Champions'));
 assert.ok(matchesSearchText(['冠軍色背'],'Champions'));
});
test('世界錦標賽商品仍照原本方式命中，不相干商品不會被帶出',()=>{
 assert.ok(searchMatch(worlds,'Champions'),'Championships 原本就包含 champions');
 assert.ok(searchMatch(worlds,'World Championships'));
 assert.ok(!searchMatch(champion,'World Championships'),'冠軍色背不應出現在世界錦標賽搜尋');
 assert.ok(!searchMatch(champion,'Championships'));
 assert.ok(!searchMatch(plain,'Champions'));
 assert.ok(!searchMatch(champion,'聯名背卡'),'聯名背卡是泛稱，不硬對應冠軍色背');
 assert.ok(!searchMatch(champion,'Pokémon Championships'),'Championships 不會被當成 Champions');
});
