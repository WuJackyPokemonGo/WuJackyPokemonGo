import {resolveMissingProductShare,parseProductSharePath,findProductByShareToken} from './product-share-path.mjs';
import {loadPublicCatalog} from './storefront-service.mjs';

const note=document.getElementById('shareFallback');
async function pageExists(path){
 try{
  const response=await fetch(path,{method:'GET',cache:'no-store'});
  return response.ok;
 }catch{return false}
}
async function loadSnapshot(){
 try{
  const response=await fetch('/data/catalog-snapshot.json',{cache:'no-cache'});
  if(!response.ok)return [];
  const data=await response.json();
  return Array.isArray(data?.products)?data.products:[];
 }catch{return []}
}

const parsed=parseProductSharePath(location.pathname);
if(parsed){
 document.documentElement.classList.add('share-pending');
 if(note){note.hidden=false;note.textContent='正在開啟商品頁…'}
 let products=await loadSnapshot();
 if(!findProductByShareToken(products,parsed.token)){
  try{products=await loadPublicCatalog()}catch{}
 }
 const result=await resolveMissingProductShare(location.href,products,{pageExists});
 if(result?.status==='redirect'){location.replace(result.href)}
 else{
  document.documentElement.classList.remove('share-pending');
  if(note)note.hidden=true;
 }
}
