// Catalog state is shareable; update it without adding history entries while typing.
const sorts=new Set(['newest','price-low','price-high','name']);
const price=value=>/^\d{1,9}(\.\d{1,2})?$/.test(value??'')?value:'';
export function readCatalogView(href){
 const params=new URL(href).searchParams,sort=params.get('sort');
 return {onlyStock:params.get('stock')==='1',min:price(params.get('min')),max:price(params.get('max')),
  sort:sorts.has(sort)?sort:'manual',tags:[...new Set(params.getAll('tag').filter(t=>t.length>0&&t.length<=80))].slice(0,20)};
}
export function catalogViewUrl(href,{onlyStock,min,max,sort,tags=[]}){
 const url=new URL(href),params=url.searchParams;
 const entries={stock:onlyStock?'1':'',min:price(min),max:price(max),sort:sorts.has(sort)?sort:''};
 for(const [key,value] of Object.entries(entries)){
  if(value)params.set(key,value);else params.delete(key);
 }
 params.delete('tag');
 for(const tag of tags)params.append('tag',tag);
 return url;
}
export function detailViewUrl(href,id){
 const url=new URL(href);
 if(id)url.searchParams.set('product',id);else url.searchParams.delete('product');
 return url;
}
