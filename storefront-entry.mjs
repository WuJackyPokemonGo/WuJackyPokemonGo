// 商店程式的進入點：先備好目前語言，再畫第一次畫面。
import {startLocale} from './storefront-locale.mjs';
startLocale().then(()=>import('./storefront.mjs'));
