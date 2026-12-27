// 測試用的極小 DOM：只做後台訂單畫面用到的部分，可以檢查順序、文字和按鈕。
class Node{constructor(tag){this.tagName=tag;this.childNodes=[];this.parent=null;this.className='';this.dataset={};this.attributes={};this.listeners={};this._text=null;this.hidden=false;
  this.classList={add:c=>{if(!this.has(c))this.className=(this.className+' '+c).trim()},remove:c=>{this.className=this.className.split(' ').filter(x=>x!==c).join(' ')},toggle:(c,on)=>on?this.classList.add(c):this.classList.remove(c),contains:c=>this.has(c)}}
 has(c){return this.className.split(' ').includes(c)}
 get children(){return this.childNodes.filter(n=>n.tagName!=='#text')}
 get textContent(){return this._text??this.childNodes.map(n=>n.textContent).join('')}
 set textContent(v){this.childNodes=[];this._text=String(v)}
 _in(nodes){if(this._text!=null&&this.tagName!=='#text'&&nodes.length){const t=new Node('#text');t._text=this._text;t.parent=this;this._text=null;this.childNodes.push(t)}return nodes.map(n=>{if(!(n instanceof Node)){const t=new Node('#text');t._text=String(n);n=t}n.remove();n.parent=this;return n})}
 append(...n){this.childNodes.push(...this._in(n))}
 prepend(...n){this.childNodes.unshift(...this._in(n))}
 replaceChildren(...n){for(const c of this.childNodes)c.parent=null;this.childNodes=[];this._text=null;this.append(...n)}
 remove(){if(this.parent){this.parent.childNodes=this.parent.childNodes.filter(c=>c!==this);this.parent=null}}
 _beside(n,at){const p=this.parent;if(!p)return;const add=p._in(n);p.childNodes.splice(p.childNodes.indexOf(this)+at,0,...add)}
 insertBefore(n,ref){ref.before(n);return n}
 after(...n){this._beside(n,1)} before(...n){this._beside(n,0)}
 setAttribute(k,v){this.attributes[k]=v} getAttribute(k){return this.attributes[k]??null} removeAttribute(k){delete this.attributes[k]}
 addEventListener(k,f){(this.listeners[k]??=[]).push(f)}
 all(){return this.children.flatMap(c=>[c,...c.all()])}
 querySelectorAll(sel){const direct=sel.startsWith(':scope > ');if(direct)sel=sel.slice(9);const m=sel.match(/^([a-z0-9]*)((?:\.[\w-]+)*)(?:\[data-(\w+)\])?$/i);if(!m)throw Error('fake-dom selector: '+sel);
  return (direct?this.children:this.all()).filter(n=>(!m[1]||n.tagName===m[1])&&m[2].split('.').filter(Boolean).every(c=>n.has(c))&&(!m[3]||m[3] in n.dataset))}
 querySelector(sel){return this.querySelectorAll(sel)[0]??null}
 showModal(){this.open=true} close(){this.open=false} focus(){} scrollIntoView(){} select(){}
}
export function fakeDocument(ids=[]){const byId=Object.fromEntries(ids.map(id=>[id,new Node('section')]));const body=new Node('body'),listeners={};
 return {title:'後台',hidden:false,body,createElement:t=>new Node(t),createTextNode:t=>{const n=new Node('#text');n._text=t;return n},getElementById:id=>byId[id]??null,querySelectorAll:()=>[],addEventListener:(k,f)=>{(listeners[k]??=[]).push(f)},fire:k=>(listeners[k]||[]).forEach(f=>f())}}
export function fakeTimers(start){let now=start,id=0;const jobs=new Map();return {now:()=>now,setTimeout:(f,ms)=>{jobs.set(++id,{f,at:now+ms});return id},clearTimeout:k=>jobs.delete(k),get size(){return jobs.size},
 async advance(ms){const end=now+ms;for(;;){const next=[...jobs].filter(([,j])=>j.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;jobs.delete(next[0]);now=Math.max(now,next[1].at);next[1].f();for(let i=0;i<8;i++)await null}now=end}}}
export const fakeStorage=(v={})=>({getItem:k=>v[k]??null,setItem:(k,x)=>{v[k]=String(x)},removeItem:k=>{delete v[k]},v});
